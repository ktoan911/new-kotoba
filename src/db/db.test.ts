import { describe, expect, it } from 'vitest'
import Dexie from 'dexie'
import { createDb, DB_VERSION, getDb, setDb, SCHEMA_VERSION } from './db'
import type { Note } from './types'
import { newId } from '../lib/ids'

function note(over: Partial<Note> = {}): Note {
  return {
    id: newId(),
    deckId: 'd1',
    word: '勉強',
    reading: 'べんきょう',
    meaning: 'học tập',
    tags: [],
    examples: [],
    createdAt: 1,
    updatedAt: 1,
    ...over,
  }
}

describe('KotobaDB', () => {
  it('opens and finds a note by [word+reading]', async () => {
    const d = createDb(`t-${newId()}`)
    const n = note()
    await d.notes.add(n)
    const found = await d.notes.where('[word+reading]').equals(['勉強', 'べんきょう']).first()
    expect(found?.id).toBe(n.id)
    expect(SCHEMA_VERSION).toBe(1)
    d.close()
  })

  it('indexes nested card fsrs.due and reviewLogs.deckId', async () => {
    const d = createDb(`t-${newId()}`)
    const fsrs = {
      due: 500, stability: 0, difficulty: 0, scheduled_days: 0,
      learning_steps: 0, reps: 0, lapses: 0, state: 0 as const,
    }
    await d.cards.add({ id: 'c1', noteId: 'n', kind: 'recognize', fsrs, suspended: false })
    const due = await d.cards.where('fsrs.due').belowOrEqual(600).toArray()
    expect(due.map((c) => c.id)).toEqual(['c1'])
    const idx = d.reviewLogs.schema.idxByName
    expect(idx.deckId).toBeDefined()
    d.close()
  })

  it('upgrades a version 1 database in place: data kept, notes get the [deckId+createdAt] index', async () => {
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
    await v1.table('notes').bulkAdd([note({ id: 'b', createdAt: 5 }), note({ id: 'a', createdAt: 9 })])
    v1.close()

    const d = createDb(name)
    await d.open()
    expect(d.verno).toBe(DB_VERSION)
    expect(await d.notes.count()).toBe(2)
    expect(await d.notes.orderBy('[deckId+createdAt]').primaryKeys()).toEqual(['b', 'a'])
    d.close()
  })

  it('setDb/getDb swap the current instance', () => {
    const d = createDb(`t-${newId()}`)
    setDb(d)
    expect(getDb()).toBe(d)
    d.close()
  })
})
