import { SCHEMA_VERSION, type KotobaDB } from './db'
import { clearUndo } from './study'
import type { Card, ConfusionPair, Deck, KanjiNote, MetaRow, Note, ReviewLog } from './types'

export interface BackupFile {
  app: 'kotoba'
  kind: 'backup'
  schemaVersion: number
  exportedAt: number
  decks: Deck[]
  notes: Note[]
  cards: Card[]
  reviewLogs: ReviewLog[]
  kanjiNotes: KanjiNote[]
  confusionPairs: ConfusionPair[]
  meta: MetaRow[]
}

const DAY_MS = 86_400_000
const REMINDER_AFTER_DAYS = 14

/** Every table with the field(s) that every row must carry (shallow sanity check only). */
const TABLE_KEYS = {
  decks: ['id'],
  notes: ['id'],
  cards: ['id'],
  reviewLogs: ['id'],
  kanjiNotes: ['char'],
  confusionPairs: ['a', 'b'],
  meta: ['key'],
} as const
type TableName = keyof typeof TABLE_KEYS
const TABLE_NAMES = Object.keys(TABLE_KEYS) as TableName[]

const NOT_BACKUP = 'Đây không phải file sao lưu của Kotoba'

export async function exportBackup(d: KotobaDB, now = Date.now()): Promise<BackupFile> {
  const file = await d.transaction('r', d.tables, async () => ({
    app: 'kotoba' as const,
    kind: 'backup' as const,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: now,
    decks: await d.decks.toArray(),
    notes: await d.notes.toArray(),
    cards: await d.cards.toArray(),
    reviewLogs: await d.reviewLogs.toArray(),
    kanjiNotes: await d.kanjiNotes.toArray(),
    confusionPairs: await d.confusionPairs.toArray(),
    meta: await d.meta.toArray(),
  }))
  // Recorded after the snapshot, so the file does not contain its own timestamp.
  await d.meta.put({ key: 'lastBackupAt', value: now })
  return file
}

/** Checks structure and version only; throws a Vietnamese `Error`. Never touches the DB. */
export function validateBackup(raw: unknown): BackupFile {
  let data = raw
  if (typeof raw === 'string') {
    try {
      data = JSON.parse(raw)
    } catch {
      throw new Error(NOT_BACKUP)
    }
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) throw new Error(NOT_BACKUP)
  const f = data as Record<string, unknown>
  if (f.app !== 'kotoba' || f.kind !== 'backup' || typeof f.schemaVersion !== 'number') throw new Error(NOT_BACKUP)
  if (f.schemaVersion > SCHEMA_VERSION) throw new Error('File sao lưu từ phiên bản mới hơn, hãy cập nhật app')
  if (typeof f.exportedAt !== 'number' || !Number.isFinite(f.exportedAt)) {
    throw new Error('File sao lưu thiếu dữ liệu: exportedAt')
  }
  for (const table of TABLE_NAMES) {
    const rows = f[table]
    const ok =
      Array.isArray(rows) &&
      rows.every(
        (r) =>
          typeof r === 'object' &&
          r !== null &&
          TABLE_KEYS[table].every((k) => (r as Record<string, unknown>)[k] !== undefined),
      )
    if (!ok) throw new Error(`File sao lưu thiếu dữ liệu: ${table}`)
  }
  // Older schema versions would be migrated in memory here; only version 1 exists so far.
  return f as unknown as BackupFile
}

/** Replaces all data in one transaction: any failure rolls back and the old data stays. */
export async function restoreBackup(d: KotobaDB, file: BackupFile): Promise<void> {
  await d.transaction('rw', d.tables, async () => {
    await Promise.all(d.tables.map((t) => t.clear()))
    await d.decks.bulkAdd(file.decks)
    await d.notes.bulkAdd(file.notes)
    await d.cards.bulkAdd(file.cards)
    await d.reviewLogs.bulkAdd(file.reviewLogs)
    await d.kanjiNotes.bulkAdd(file.kanjiNotes)
    await d.confusionPairs.bulkAdd(file.confusionPairs)
    await d.meta.bulkAdd(file.meta)
    // The file holds the stamp of the backup before it (or none); restoring it counts as being backed up as of its own export.
    const stamp = file.meta.find((m) => m.key === 'lastBackupAt')?.value
    const previous = typeof stamp === 'number' && Number.isFinite(stamp) ? stamp : 0
    await d.meta.put({ key: 'lastBackupAt', value: Math.max(previous, file.exportedAt) })
  })
  clearUndo()
}

export async function wipeAll(d: KotobaDB): Promise<void> {
  await d.transaction('rw', d.tables, async () => {
    await Promise.all(d.tables.map((t) => t.clear()))
  })
  clearUndo()
}

export function backupFileName(now: number): string {
  const t = new Date(now)
  const mm = String(t.getMonth() + 1).padStart(2, '0')
  const dd = String(t.getDate()).padStart(2, '0')
  return `kotoba-backup-${t.getFullYear()}-${mm}-${dd}.json`
}

/** More than 14 days since the last backup (or never), and there is something to lose. */
export function needsBackupReminder(lastBackupAt: number | undefined, hasData: boolean, now: number): boolean {
  if (!hasData) return false
  return lastBackupAt === undefined || now - lastBackupAt > REMINDER_AFTER_DAYS * DAY_MS
}
