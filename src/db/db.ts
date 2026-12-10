import Dexie, { type EntityTable } from 'dexie'
import type { Card, ConfusionPair, Deck, KanjiNote, MetaRow, Note, ReviewLog } from './types'

/** Version of the data format (backup files). Unchanged by index-only database upgrades. */
export const SCHEMA_VERSION = 1

/**
 * IndexedDB version. 1: first release. 2: index `[deckId+createdAt]` on notes, so the study queue reads
 * which deck each note is in and when it was added from the index alone, never the notes themselves.
 */
export const DB_VERSION = 2

const STORES_V1 = {
  decks: 'id, parentId, name',
  notes: 'id, deckId, [word+reading], updatedAt, *tags, jlpt',
  cards: 'id, noteId, kind, fsrs.due, fsrs.state, suspended',
  reviewLogs: 'id, cardId, reviewedAt, mode, deckId',
  kanjiNotes: 'char',
  confusionPairs: '[a+b]',
  meta: 'key',
}

export class KotobaDB extends Dexie {
  decks!: EntityTable<Deck, 'id'>
  notes!: EntityTable<Note, 'id'>
  cards!: EntityTable<Card, 'id'>
  reviewLogs!: EntityTable<ReviewLog, 'id'>
  kanjiNotes!: EntityTable<KanjiNote, 'char'>
  confusionPairs!: EntityTable<ConfusionPair, 'a'>
  meta!: EntityTable<MetaRow, 'key'>

  constructor(name: string) {
    super(name)
    this.version(1).stores(STORES_V1)
    // Adding an index needs no data migration: IndexedDB builds it from the stored notes.
    this.version(DB_VERSION).stores({
      ...STORES_V1,
      notes: 'id, deckId, [word+reading], updatedAt, *tags, jlpt, [deckId+createdAt]',
    })
  }
}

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
