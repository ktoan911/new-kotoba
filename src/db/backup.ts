import { OWNER_META_KEY, SCHEMA_VERSION, type KotobaDB } from './db'
import { migrateLegacy, type LegacyCard, type LegacyNote } from './legacy'
import { sanitizeSettings } from './settings'
import { clearUndo } from './study'
import type { Card, Deck, MetaRow, Note, ReviewLog } from './types'

export interface BackupFile {
  app: 'kotoba'
  kind: 'backup'
  schemaVersion: number
  exportedAt: number
  decks: Deck[]
  notes: Note[]
  cards: Card[]
  reviewLogs: ReviewLog[]
  meta: MetaRow[]
}

const DAY_MS = 86_400_000
const REMINDER_AFTER_DAYS = 14

type Row = Record<string, unknown>

const isStr = (v: unknown): v is string => typeof v === 'string'
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isBool = (v: unknown): v is boolean => typeof v === 'boolean'
const isObj = (v: unknown): v is Row => typeof v === 'object' && v !== null && !Array.isArray(v)
const optStr = (v: unknown) => v === undefined || isStr(v)
const optNum = (v: unknown) => v === undefined || isNum(v)
const strArray = (v: unknown) => Array.isArray(v) && v.every(isStr)
const isState = (v: unknown) => v === 0 || v === 1 || v === 2 || v === 3
const isRating = (v: unknown) => v === 1 || v === 2 || v === 3 || v === 4

const FSRS_NUMBERS = ['due', 'stability', 'difficulty', 'scheduled_days', 'learning_steps', 'reps', 'lapses']

export const isFsrsCard = (f: unknown) =>
  isObj(f) && FSRS_NUMBERS.every((k) => isNum(f[k])) && isState(f.state) && optNum(f.last_review)

const isDeck = (r: Row) =>
  isStr(r.id) &&
  isStr(r.name) &&
  optStr(r.parentId) &&
  optNum(r.newPerDay) &&
  optNum(r.starredOnlyUntil) &&
  isBool(r.archived) &&
  isNum(r.createdAt)
const isLog = (r: Row) =>
  isStr(r.id) &&
  isStr(r.cardId) &&
  isStr(r.deckId) &&
  isRating(r.rating) &&
  isNum(r.reviewedAt) &&
  isNum(r.durationMs) &&
  (r.mode === 'srs' || r.mode === 'practice') &&
  isObj(r.fsrsLog) &&
  isState(r.fsrsLog.state) &&
  (r.newNote === undefined || isBool(r.newNote)) &&
  optStr(r.typedAnswer)
const isMeta = (r: Row) => isStr(r.key)

/**
 * Per table, what every row of a current (format 2) file must look like: the fields the app reads without
 * checking (the queue, the statistics, the word list). A row that fails would break those screens after
 * the restore.
 */
const ROW_CHECKS = {
  decks: isDeck,
  notes: (r: Row) =>
    isStr(r.id) &&
    isStr(r.deckId) &&
    isStr(r.front) &&
    isStr(r.back) &&
    strArray(r.tags) &&
    optStr(r.image) &&
    optNum(r.starredAt) &&
    isNum(r.createdAt) &&
    isNum(r.updatedAt),
  cards: (r: Row) => isStr(r.id) && isStr(r.noteId) && isFsrsCard(r.fsrs) && isBool(r.suspended) && optNum(r.buriedUntil),
  reviewLogs: isLog,
  meta: isMeta,
} satisfies Record<string, (r: Row) => boolean>
type TableName = keyof typeof ROW_CHECKS

/** Whether a row has the shape a current table holds (the same check a restore makes). */
export function isValidRow(table: TableName, row: unknown): boolean {
  return isObj(row) && ROW_CHECKS[table](row)
}
/** The tables of a backup, in the order they are written. Must name every table of the database. */
export const TABLE_NAMES = Object.keys(ROW_CHECKS) as TableName[]

const NOTE_OPTIONAL_STRINGS_V1 = ['readingDotted', 'hanviet', 'pos', 'mnemonic', 'soundAlike', 'image']
const CARD_KINDS_V1 = new Set(['recognize', 'recall', 'reading', 'cloze', 'listen', 'kanjiReadings'])
const isExampleV1 = (e: unknown) => isObj(e) && isStr(e.jp) && optStr(e.reading) && optStr(e.vi)

/** The phase-1 rules for a format-1 file, unchanged: such a file is checked, then converted (spec §5.1). */
const ROW_CHECKS_V1 = {
  decks: isDeck,
  notes: (r: Row) =>
    isStr(r.id) &&
    isStr(r.deckId) &&
    isStr(r.word) &&
    isStr(r.reading) &&
    isStr(r.meaning) &&
    strArray(r.tags) &&
    Array.isArray(r.examples) &&
    r.examples.every(isExampleV1) &&
    isNum(r.createdAt) &&
    isNum(r.updatedAt) &&
    NOTE_OPTIONAL_STRINGS_V1.every((k) => optStr(r[k])) &&
    (r.jlpt === undefined || ['N5', 'N4', 'N3', 'N2', 'N1'].includes(r.jlpt as string)) &&
    (r.pitch === undefined || (Array.isArray(r.pitch) && r.pitch.every(isNum))),
  cards: (r: Row) =>
    isStr(r.id) &&
    isStr(r.noteId) &&
    CARD_KINDS_V1.has(r.kind as string) &&
    isFsrsCard(r.fsrs) &&
    isBool(r.suspended) &&
    optNum(r.buriedUntil) &&
    optNum(r.unlockedAt),
  reviewLogs: isLog,
  kanjiNotes: (r: Row) => isStr(r.char) && optStr(r.keyword) && optStr(r.story) && (r.readings === undefined || strArray(r.readings)),
  confusionPairs: (r: Row) => isStr(r.a) && isStr(r.b) && isNum(r.count) && isNum(r.lastAt),
  meta: isMeta,
} satisfies Record<string, (r: Row) => boolean>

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
    meta: (await d.meta.toArray()).filter((m) => m.key !== OWNER_META_KEY),
  }))
  // Recorded after the snapshot, so the file does not contain its own timestamp.
  await d.meta.put({ key: 'lastBackupAt', value: now })
  return file
}

/** Checks structure, version and every row's shape; throws a Vietnamese `Error`. Never touches the DB. */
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
  const checks: Record<string, (r: Row) => boolean> = f.schemaVersion < 2 ? ROW_CHECKS_V1 : ROW_CHECKS
  for (const [table, check] of Object.entries(checks)) {
    const rows = f[table]
    if (!Array.isArray(rows)) throw new Error(`File sao lưu thiếu dữ liệu: ${table}`)
    const bad = rows.findIndex((r) => !isObj(r) || !check(r))
    if (bad >= 0) throw new Error(`File sao lưu thiếu dữ liệu: ${table} (mục ${bad + 1})`)
  }
  if (f.schemaVersion >= 2) return f as unknown as BackupFile
  // A phase-1 file becomes a current one in memory, as the database upgrade converts it (kanjiNotes and
  // confusionPairs are left out).
  const { notes, cards, logs } = migrateLegacy(
    f.notes as LegacyNote[],
    f.cards as LegacyCard[],
    f.reviewLogs as ReviewLog[],
  )
  return {
    app: 'kotoba',
    kind: 'backup',
    schemaVersion: SCHEMA_VERSION,
    exportedAt: f.exportedAt,
    decks: f.decks as Deck[],
    notes,
    cards,
    reviewLogs: logs,
    meta: f.meta as MetaRow[],
  }
}

/**
 * Meta rows as they will be stored: the settings value keeps only well-formed known fields, and a
 * per-day "+5 từ mới" counter that is not a number is dropped (the queue adds it to the limits).
 */
export function sanitizeMeta(rows: MetaRow[]): MetaRow[] {
  return rows.flatMap((row) => {
    if (row.key === OWNER_META_KEY) return []
    if (row.key === 'settings') return [{ key: row.key, value: sanitizeSettings(row.value) }]
    if (row.key.startsWith('extraNew:') && !isNum(row.value)) return []
    return [row]
  })
}

/**
 * Replaces all data in one transaction: any failure rolls back and the old data stays. The file is
 * validated again first, so nothing is written when a row is malformed, whoever the caller is.
 */
export async function restoreBackup(d: KotobaDB, unchecked: BackupFile): Promise<void> {
  const file = validateBackup(unchecked)
  const meta = sanitizeMeta(file.meta)
  await d.transaction('rw', d.tables, async () => {
    const owner = await d.meta.get(OWNER_META_KEY)
    await Promise.all(d.tables.map((t) => t.clear()))
    if (owner) await d.meta.put(owner)
    await d.decks.bulkAdd(file.decks)
    await d.notes.bulkAdd(file.notes)
    await d.cards.bulkAdd(file.cards)
    await d.reviewLogs.bulkAdd(file.reviewLogs)
    await d.meta.bulkAdd(meta)
    // The file holds the stamp of the backup before it (or none); restoring it counts as being backed up as of its own export.
    const stamp = meta.find((m) => m.key === 'lastBackupAt')?.value
    const previous = typeof stamp === 'number' && Number.isFinite(stamp) ? stamp : 0
    await d.meta.put({ key: 'lastBackupAt', value: Math.max(previous, file.exportedAt) })
  })
  clearUndo()
}

export async function wipeAll(d: KotobaDB): Promise<void> {
  await d.transaction('rw', d.tables, async () => {
    const owner = await d.meta.get(OWNER_META_KEY)
    await Promise.all(d.tables.map((t) => t.clear()))
    if (owner) await d.meta.put(owner)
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
