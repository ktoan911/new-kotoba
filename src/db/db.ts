import Dexie, { type EntityTable, type Transaction } from 'dexie'
import { migrateLegacy, type LegacyCard, type LegacyNote } from './legacy'
import { sanitizeSettings } from './settings'
import type { Card, Deck, MetaRow, Note, ReviewLog } from './types'

/** Version of the data format (backup files). 1: phase 1 (word, reading, meaning…). 2: front/back notes. */
export const SCHEMA_VERSION = 2

/**
 * IndexedDB version. 1: first release. 2: index `[deckId+createdAt]` on notes, so the study queue reads
 * which deck each note is in and when it was added from the index alone, never the notes themselves.
 * 3: front/back notes with one card each; `kanjiNotes` and `confusionPairs` dropped (spec §5.1).
 * 4: index `starredAt` on notes, so the queue finds the starred notes without reading every note.
 */
export const DB_VERSION = 4

const STORES_V1 = {
  decks: 'id, parentId, name',
  notes: 'id, deckId, [word+reading], updatedAt, *tags, jlpt',
  cards: 'id, noteId, kind, fsrs.due, fsrs.state, suspended',
  reviewLogs: 'id, cardId, reviewedAt, mode, deckId',
  kanjiNotes: 'char',
  confusionPairs: '[a+b]',
  meta: 'key',
}

const STORES_V2 = { ...STORES_V1, notes: 'id, deckId, [word+reading], updatedAt, *tags, jlpt, [deckId+createdAt]' }

export const STORES_V3 = {
  decks: 'id, parentId, name',
  notes: 'id, deckId, [deckId+front], updatedAt, *tags, [deckId+createdAt]',
  cards: 'id, noteId, fsrs.due, fsrs.state, suspended',
  reviewLogs: 'id, cardId, reviewedAt, mode, deckId',
  kanjiNotes: null,
  confusionPairs: null,
  meta: 'key',
}

/** Notes without `starredAt` are not in its index: the index holds the starred notes only. */
export const STORES_V4 = { ...STORES_V3, notes: `${STORES_V3.notes}, starredAt` }

/**
 * v2 → v3, in the version change transaction: every note converted by `legacyToFlash`, one card kept per
 * note, logs of the dropped cards moved to the kept one, settings stripped of the removed keys. Total on
 * malformed rows (see `legacy.ts`), so the database always opens.
 */
async function upgradeToFlash(tx: Transaction): Promise<void> {
  const [notes, cards, logs, settings] = await Promise.all([
    tx.table<LegacyNote>('notes').toArray(),
    tx.table<LegacyCard>('cards').toArray(),
    tx.table<ReviewLog>('reviewLogs').toArray(),
    tx.table<MetaRow>('meta').get('settings'),
  ])
  const out = migrateLegacy(notes, cards, logs)
  const before = new Map(logs.map((l) => [l.id, l.cardId]))
  await tx.table('notes').clear()
  await tx.table('notes').bulkAdd(out.notes)
  await tx.table('cards').clear()
  await tx.table('cards').bulkAdd(out.cards)
  await tx.table('reviewLogs').bulkPut(out.logs.filter((l) => before.get(l.id) !== l.cardId))
  if (settings) await tx.table('meta').put({ key: 'settings', value: sanitizeSettings(settings.value) })
}

export class KotobaDB extends Dexie {
  decks!: EntityTable<Deck, 'id'>
  notes!: EntityTable<Note, 'id'>
  cards!: EntityTable<Card, 'id'>
  reviewLogs!: EntityTable<ReviewLog, 'id'>
  meta!: EntityTable<MetaRow, 'key'>

  constructor(name: string) {
    super(name)
    this.version(1).stores(STORES_V1)
    // Adding an index needs no data migration: IndexedDB builds it from the stored notes.
    this.version(2).stores(STORES_V2)
    this.version(3).stores(STORES_V3).upgrade(upgradeToFlash)
    this.version(DB_VERSION).stores(STORES_V4)
  }
}

/**
 * Meta key of the `kotoba` database (the owner's account, spec 2026-12-15 accounts): the SHA-256 of the token
 * of the account that may open it. Device-only: never in a backup, kept through a wipe or a restore.
 */
export const OWNER_META_KEY = 'legacyOwner'

export function createDb(name = 'kotoba'): KotobaDB {
  return new KotobaDB(name)
}

export const db = createDb()

let current: KotobaDB | undefined

export function getDb(): KotobaDB {
  current ??= db
  return current
}

export function setDb(d: KotobaDB): void {
  current = d
}
