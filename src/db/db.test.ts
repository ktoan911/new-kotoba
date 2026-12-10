import { describe, expect, it } from 'vitest'
import Dexie from 'dexie'
import { createDb, DB_VERSION, getDb, setDb, SCHEMA_VERSION } from './db'
import type { Note } from './types'
import { newId } from '../lib/ids'

function note(over: Partial<Note> = {}): Note {
  return {
    id: newId(),
    deckId: 'd1',
    front: '勉強',
    back: 'べんきょう\nhọc tập',
    tags: [],
    createdAt: 1,
    updatedAt: 1,
    ...over,
  }
}

describe('KotobaDB', () => {
  it('opens and finds a note by [deckId+front]', async () => {
    const d = createDb(`t-${newId()}`)
    const n = note()
    await d.notes.add(n)
    const found = await d.notes.where('[deckId+front]').equals(['d1', '勉強']).first()
    expect(found?.id).toBe(n.id)
    expect(SCHEMA_VERSION).toBe(2)
    d.close()
  })

  it('indexes nested card fsrs.due and reviewLogs.deckId', async () => {
    const d = createDb(`t-${newId()}`)
    const fsrs = {
      due: 500, stability: 0, difficulty: 0, scheduled_days: 0,
      learning_steps: 0, reps: 0, lapses: 0, state: 0 as const,
    }
    await d.cards.add({ id: 'c1', noteId: 'n', fsrs, suspended: false })
    const due = await d.cards.where('fsrs.due').belowOrEqual(600).toArray()
    expect(due.map((c) => c.id)).toEqual(['c1'])
    const idx = d.reviewLogs.schema.idxByName
    expect(idx.deckId).toBeDefined()
    d.close()
  })

  it('upgrades a version 1 database through version 2 to 3: notes keep their order on [deckId+createdAt]', async () => {
    const name = `t-${newId()}`
    const v1 = new Dexie(name)
    v1.version(1).stores({
      decks: 'id, parentId, name',
      notes: 'id, deckId, [word+reading], updatedAt, *tags, jlpt',
      cards: 'id, noteId, kind, fsrs.due, fsrs.state, suspended',
      reviewLogs: 'id, cardId, reviewedAt, mode, deckId',
      kanjiNotes: 'char',
      confusionPairs: '[a+b]',
      meta: 'key',
    })
    const old = (id: string, createdAt: number) => ({
      id,
      deckId: 'd1',
      word: id,
      reading: id,
      meaning: 'nghĩa',
      tags: [],
      examples: [],
      createdAt,
      updatedAt: createdAt,
    })
    await v1.table('notes').bulkAdd([old('b', 5), old('a', 9)])
    v1.close()

    const d = createDb(name)
    await d.open()
    expect(d.verno).toBe(DB_VERSION)
    expect(await d.notes.count()).toBe(2)
    expect(await d.notes.orderBy('[deckId+createdAt]').primaryKeys()).toEqual(['b', 'a'])
    // A note without cards gets its one card.
    expect(await d.cards.count()).toBe(2)
    d.close()
  })

  it('setDb/getDb swap the current instance', () => {
    const d = createDb(`t-${newId()}`)
    setDb(d)
    expect(getDb()).toBe(d)
    d.close()
  })
})
