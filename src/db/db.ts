import Dexie, { type EntityTable } from 'dexie'
import type { Card, ConfusionPair, Deck, KanjiNote, MetaRow, Note, ReviewLog } from './types'

export const SCHEMA_VERSION = 1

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
    this.version(SCHEMA_VERSION).stores({
      decks: 'id, parentId, name',
      notes: 'id, deckId, [word+reading], updatedAt, *tags, jlpt',
      cards: 'id, noteId, kind, fsrs.due, fsrs.state, suspended',
      reviewLogs: 'id, cardId, reviewedAt, mode, deckId',
      kanjiNotes: 'char',
      confusionPairs: '[a+b]',
      meta: 'key',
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
