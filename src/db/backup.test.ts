import { describe, expect, it } from 'vitest'
import {
  backupFileName,
  exportBackup,
  needsBackupReminder,
  restoreBackup,
  TABLE_NAMES,
  validateBackup,
  wipeAll,
  type BackupFile,
} from './backup'
import { createDb, SCHEMA_VERSION, type KotobaDB } from './db'
import { createDeck } from './decks'
import { addNote } from './notes'
import { getMeta, getSettings, saveSettings, setMeta } from './settings'
import { clearUndo, grade, loadQueue, undoDepth } from './study'
import { newId } from '../lib/ids'

const fresh = () => createDb(`t-${newId()}`)
const NOW = new Date('2026-12-10T10:00:00+07:00').getTime()
const DAY = 86_400_000
const base = { tags: [], examples: [] }

async function seed(d: KotobaDB) {
  const a = await createDeck(d, { name: 'Bài 1' }, NOW)
  const b = await createDeck(d, { name: 'Bài 2', parentId: a.id }, NOW)
  const n1 = await addNote(d, a.id, { ...base, word: '勉強', reading: 'べんきょう', meaning: 'học', tags: ['N5'] }, NOW)
  await addNote(d, a.id, { ...base, word: '食べる', reading: 'たべる', meaning: 'ăn' }, NOW)
  await addNote(d, b.id, { ...base, word: '水', reading: 'みず', meaning: 'nước' }, NOW)
  const card = (await d.cards.where('noteId').equals(n1.id).toArray())[0]
  await grade(d, card.id, 3, { now: NOW, durationMs: 4200 })
  await d.kanjiNotes.put({ char: '勉', keyword: 'cố gắng', story: 'Chuyện', readings: ['べん'] })
  await d.confusionPairs.put({ a: '水', b: '氷', count: 2, lastAt: NOW })
  await saveSettings(d, { newPerDay: 7, theme: 'dark' })
  await setMeta(d, 'extraNew:2026-12-10', 5)
}

const tables = ['decks', 'notes', 'cards', 'reviewLogs', 'kanjiNotes', 'confusionPairs', 'meta'] as const
async function dump(d: KotobaDB) {
  return Object.fromEntries(
    await Promise.all(
      tables.map(async (t) => [t, (await d[t].toArray()) as unknown[]] as const),
    ),
  ) as Record<(typeof tables)[number], unknown[]>
}
const byKey = (rows: unknown[]) =>
  [...(rows as Record<string, string>[])].sort((x, y) =>
    String(x.id ?? x.char ?? x.a ?? x.key).localeCompare(String(y.id ?? y.char ?? y.a ?? y.key)),
  )

describe('backup round trip', () => {
  it('export -> wipe -> restore gives identical tables', async () => {
    const d = fresh()
    await seed(d)
    const before = await dump(d)
    const file = await exportBackup(d, NOW)
    expect(file).toMatchObject({ app: 'kotoba', kind: 'backup', schemaVersion: SCHEMA_VERSION, exportedAt: NOW })
    expect(file.meta.some((m) => m.key === 'lastBackupAt')).toBe(false)
    expect((await d.meta.get('lastBackupAt'))?.value).toBe(NOW)

    await wipeAll(d)
    expect((await dump(d)).notes).toHaveLength(0)

    await restoreBackup(d, validateBackup(JSON.parse(JSON.stringify(file))))
    const after = await dump(d)
    for (const t of tables) {
      if (t === 'meta') continue
      expect(byKey(after[t])).toEqual(byKey(before[t]))
    }
    const noStamp = (rows: unknown[]) => byKey(rows.filter((m) => (m as { key: string }).key !== 'lastBackupAt'))
    expect(noStamp(after.meta)).toEqual(noStamp(before.meta))
    expect(after.reviewLogs).toHaveLength(1)
    expect(after.kanjiNotes).toHaveLength(1)
  })

  it('restore replaces existing data instead of merging', async () => {
    const d = fresh()
    await seed(d)
    const file = await exportBackup(d, NOW)
    await d.decks.put({ id: 'extra', name: 'Thừa', archived: false, createdAt: NOW })
    await restoreBackup(d, file)
    expect(await d.decks.get('extra')).toBeUndefined()
    expect(await d.decks.count()).toBe(2)
  })

  it('restoring a later backup sets lastBackupAt to its exportedAt', async () => {
    const d = fresh()
    await seed(d)
    await exportBackup(d, NOW - 3 * DAY)
    const second = await exportBackup(d, NOW - 2 * DAY)
    expect(second.meta.find((m) => m.key === 'lastBackupAt')?.value).toBe(NOW - 3 * DAY)
    await exportBackup(d, NOW) // a newer backup exists in the DB, but we restore the older file
    await restoreBackup(d, validateBackup(JSON.parse(JSON.stringify(second))))
    expect((await d.meta.get('lastBackupAt'))?.value).toBe(second.exportedAt)
    expect(needsBackupReminder(second.exportedAt, true, second.exportedAt + 1000)).toBe(false)
    const empty = fresh()
    await restoreBackup(empty, await exportBackup(fresh(), NOW))
    expect((await empty.meta.get('lastBackupAt'))?.value).toBe(NOW)
  })

  it('clears the undo stack on restore and wipe', async () => {
    const d = fresh()
    await seed(d)
    expect(undoDepth()).toBeGreaterThan(0)
    const file = await exportBackup(d, NOW)
    await restoreBackup(d, file)
    expect(undoDepth()).toBe(0)
    clearUndo()
  })

  it('wipeAll clears undo too', async () => {
    const d = fresh()
    await seed(d)
    await wipeAll(d)
    expect(undoDepth()).toBe(0)
  })

  it('a write failing midway rolls back and keeps the old data', async () => {
    const d = fresh()
    await seed(d)
    const before = await dump(d)
    const file = await exportBackup(d, NOW)
    const dup = file.cards[0]
    const bad: BackupFile = { ...file, decks: [], notes: [], cards: [dup, dup] }
    await expect(restoreBackup(d, bad)).rejects.toThrow()
    const after = await dump(d)
    for (const t of tables) {
      if (t === 'meta') continue
      expect(byKey(after[t])).toEqual(byKey(before[t]))
    }
    expect(after.notes.length).toBeGreaterThan(0)
  })
})

describe('validateBackup', () => {
  const good = async () => exportBackup(fresh(), NOW)

  it('rejects things that are not a Kotoba backup', () => {
    for (const raw of [{ app: 'other' }, null, 42, [], 'not json', '{"app":"x"}']) {
      expect(() => validateBackup(raw)).toThrow('Đây không phải file sao lưu của Kotoba')
    }
  })

  it('rejects a missing or non-array table', async () => {
    const f = (await good()) as unknown as Record<string, unknown>
    const { cards, ...rest } = f
    void cards
    expect(() => validateBackup(rest)).toThrow('File sao lưu thiếu dữ liệu: cards')
    expect(() => validateBackup({ ...f, notes: {} })).toThrow('File sao lưu thiếu dữ liệu: notes')
  })

  it('rejects a missing or non-finite exportedAt', async () => {
    const f = await good()
    expect(() => validateBackup({ ...f, exportedAt: 'x' })).toThrow('File sao lưu thiếu dữ liệu: exportedAt')
    expect(() => validateBackup({ ...f, exportedAt: undefined })).toThrow('File sao lưu thiếu dữ liệu: exportedAt')
    expect(() => validateBackup({ ...f, exportedAt: Infinity })).toThrow('File sao lưu thiếu dữ liệu: exportedAt')
  })

  it('rejects a newer schema version', async () => {
    const f = await good()
    expect(() => validateBackup({ ...f, schemaVersion: 99 })).toThrow(
      'File sao lưu từ phiên bản mới hơn, hãy cập nhật app',
    )
  })

  it('rejects rows without a key', async () => {
    const f = await good()
    expect(() => validateBackup({ ...f, notes: [{ word: 'x' }] })).toThrow('File sao lưu thiếu dữ liệu: notes')
    expect(() => validateBackup({ ...f, notes: [null] })).toThrow('File sao lưu thiếu dữ liệu: notes')
  })

  it('accepts an object, a JSON string, and an older version', async () => {
    const f = await good()
    expect(validateBackup(f)).toEqual(f)
    expect(validateBackup(JSON.stringify(f))).toEqual(f)
    expect(validateBackup({ ...f, schemaVersion: 0 }).schemaVersion).toBe(0)
  })

  it('accepts a backup of a database with every kind of row', async () => {
    const d = fresh()
    await seed(d)
    const f = await exportBackup(d, NOW)
    expect(validateBackup(JSON.stringify(f))).toEqual(f)
  })

  it('names every table of the database (a new table must be backed up too)', () => {
    expect([...TABLE_NAMES].sort()).toEqual(fresh().tables.map((t) => t.name).sort())
  })

  // Each of these would make the queue, the statistics or the word list throw on every load after a restore.
  const corruptions: [string, (f: BackupFile) => void, string][] = [
    ['card without fsrs', (f) => delete (f.cards[0] as Partial<BackupFile['cards'][0]>).fsrs, 'cards'],
    ['card state out of range', (f) => Object.assign(f.cards[0].fsrs, { state: 7 }), 'cards'],
    ['card due not a number', (f) => Object.assign(f.cards[0].fsrs, { due: '2026-12-10' }), 'cards'],
    ['card of an unknown kind', (f) => Object.assign(f.cards[0], { kind: 'other' }), 'cards'],
    ['card without noteId', (f) => delete (f.cards[0] as Partial<BackupFile['cards'][0]>).noteId, 'cards'],
    ['note without tags', (f) => delete (f.notes[0] as Partial<BackupFile['notes'][0]>).tags, 'notes'],
    ['note examples not an array', (f) => Object.assign(f.notes[0], { examples: 'x' }), 'notes'],
    ['note word not a string', (f) => Object.assign(f.notes[0], { word: 42 }), 'notes'],
    ['note without deckId', (f) => delete (f.notes[0] as Partial<BackupFile['notes'][0]>).deckId, 'notes'],
    ['log without reviewedAt', (f) => delete (f.reviewLogs[0] as Partial<BackupFile['reviewLogs'][0]>).reviewedAt, 'reviewLogs'],
    ['log of an unknown mode', (f) => Object.assign(f.reviewLogs[0], { mode: 'x' }), 'reviewLogs'],
    ['log without cardId', (f) => delete (f.reviewLogs[0] as Partial<BackupFile['reviewLogs'][0]>).cardId, 'reviewLogs'],
    ['deck name missing', (f) => delete (f.decks[0] as Partial<BackupFile['decks'][0]>).name, 'decks'],
  ]

  it.each(corruptions)('rejects a structurally wrong row before any write: %s', async (_, corrupt, table) => {
    const d = fresh()
    await seed(d)
    const before = await dump(d)
    const f = structuredClone(await exportBackup(d, NOW))
    const metaAfterExport = await d.meta.toArray()
    corrupt(f)

    expect(() => validateBackup(JSON.stringify(f))).toThrow(`File sao lưu thiếu dữ liệu: ${table} (mục 1)`)
    // restoreBackup checks again, so even a caller that skipped validation writes nothing.
    await expect(restoreBackup(d, f)).rejects.toThrow(`File sao lưu thiếu dữ liệu: ${table}`)
    expect(await dump(d)).toEqual({ ...before, meta: metaAfterExport })
    const s = await getSettings(d)
    await expect(loadQueue(d, { deckIds: s.selectedDeckIds, direction: s.cardDirection, now: NOW })).resolves.toBeDefined()
  })

  it('restore keeps only well-formed settings fields and drops a malformed extraNew counter', async () => {
    const d = fresh()
    await seed(d)
    const f = structuredClone(await exportBackup(d, NOW))
    const settings = f.meta.find((m) => m.key === 'settings')!
    settings.value = { newPerDay: 7, enabledKinds: 'recall', selectedDeckIds: 5, dayStartsAt: 'x', theme: 'dark', junk: 1 }
    f.meta.push({ key: 'extraNew:2026-12-11', value: '5' })
    await restoreBackup(d, validateBackup(JSON.stringify(f)))

    expect(await getMeta(d, 'settings')).toEqual({ newPerDay: 7, theme: 'dark' })
    expect(await getMeta(d, 'extraNew:2026-12-11')).toBeUndefined()
    expect(await getMeta(d, 'extraNew:2026-12-10')).toBe(5)
    const s = await getSettings(d)
    expect(s).toMatchObject({ newPerDay: 7, theme: 'dark', enabledKinds: ['recognize', 'recall'], selectedDeckIds: [], dayStartsAt: 4 })
    const { counts } = await loadQueue(d, { deckIds: s.selectedDeckIds, direction: s.cardDirection, now: NOW })
    expect(counts.new + counts.learning + counts.review).toBeGreaterThan(0)
  })
})

describe('helpers', () => {
  it('backupFileName uses the local date', () => {
    expect(backupFileName(NOW)).toBe('kotoba-backup-2026-12-10.json')
  })

  it('needsBackupReminder: more than 14 days with data', () => {
    expect(needsBackupReminder(NOW - 15 * DAY, true, NOW)).toBe(true)
    expect(needsBackupReminder(NOW - 14 * DAY + 60_000, true, NOW)).toBe(false)
    expect(needsBackupReminder(NOW - 15 * DAY, false, NOW)).toBe(false)
    expect(needsBackupReminder(undefined, true, NOW)).toBe(true)
    expect(needsBackupReminder(undefined, false, NOW)).toBe(false)
  })
})
