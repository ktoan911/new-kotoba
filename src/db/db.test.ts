import { describe, expect, it } from 'vitest'
import { createDb, getDb, setDb, SCHEMA_VERSION } from './db'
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

  it('setDb/getDb swap the current instance', () => {
    const d = createDb(`t-${newId()}`)
    setDb(d)
    expect(getDb()).toBe(d)
    d.close()
  })
})
