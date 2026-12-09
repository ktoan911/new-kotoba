import { describe, expect, it } from 'vitest'
import {
  computeStreak,
  forecast,
  heatmap,
  newPerWeek,
  noteStatus,
  overloadWarning,
  retention,
  statusDistribution,
  studyTimeToday,
  topLapses,
} from './stats'
import type { Card, FsrsState, Note, ReviewLog } from '../db/types'

const DAY = 86_400_000
const DS = 4
const NOW = new Date('2026-12-10T10:00:00+07:00').getTime()

let seq = 0
function log(daysAgo: number, over: Partial<ReviewLog> = {}, hour = 12): ReviewLog {
  const t = new Date(NOW)
  t.setDate(t.getDate() - daysAgo)
  t.setHours(hour, 0, 0, 0)
  return {
    id: `l${seq++}`,
    cardId: 'c',
    rating: 3,
    reviewedAt: t.getTime(),
    durationMs: 1000,
    mode: 'srs',
    deckId: 'd',
    fsrsLog: { rating: 3, state: 2, due: 0, stability: 1, difficulty: 1, scheduled_days: 1, learning_steps: 0, review: 0 },
    ...over,
  }
}
const many = (daysAgo: number, n: number, over: Partial<ReviewLog> = {}) =>
  Array.from({ length: n }, () => log(daysAgo, over))

function card(state: FsrsState, over: { due?: number; sched?: number; lapses?: number; suspended?: boolean; noteId?: string } = {}): Card {
  return {
    id: `c${seq++}`,
    noteId: over.noteId ?? 'n',
    kind: 'recognize',
    suspended: over.suspended ?? false,
    fsrs: {
      due: over.due ?? NOW,
      stability: 1,
      difficulty: 1,
      scheduled_days: over.sched ?? 0,
      learning_steps: 0,
      reps: 1,
      lapses: over.lapses ?? 0,
      state,
    },
  }
}

describe('computeStreak', () => {
  it('counts 3 consecutive goal days including today', () => {
    const logs = [...many(0, 5), ...many(1, 5), ...many(2, 6)]
    expect(computeStreak(logs, 5, NOW, DS)).toEqual({ current: 3, longest: 3 })
  })

  it('today not met yet does not break the streak', () => {
    const logs = [...many(0, 2), ...many(1, 5), ...many(2, 5)]
    expect(computeStreak(logs, 5, NOW, DS).current).toBe(2)
  })

  it('a day under the goal breaks the streak; longest is kept', () => {
    const logs = [...many(0, 5), ...many(1, 4), ...many(2, 5), ...many(3, 5), ...many(4, 5)]
    expect(computeStreak(logs, 5, NOW, DS)).toEqual({ current: 1, longest: 3 })
  })

  it('a gap day resets current to 0 when neither today nor yesterday is met', () => {
    expect(computeStreak([...many(2, 5), ...many(3, 5)], 5, NOW, DS)).toEqual({ current: 0, longest: 2 })
  })

  it('ignores practice logs and respects the day boundary', () => {
    expect(computeStreak(many(0, 9, { mode: 'practice' }), 5, NOW, DS)).toEqual({ current: 0, longest: 0 })
    // 02:00 belongs to the previous study day
    const early = Array.from({ length: 5 }, () => log(0, {}, 2))
    expect(computeStreak(early, 5, NOW, DS).current).toBe(1)
    expect(computeStreak(early, 5, new Date('2026-12-10T10:00:00+07:00').getTime(), DS).longest).toBe(1)
  })

  it('no logs', () => {
    expect(computeStreak([], 5, NOW, DS)).toEqual({ current: 0, longest: 0 })
  })
})

describe('retention', () => {
  it('exact 3/4 and filters (state, mode, window)', () => {
    const logs = [log(1), log(1), log(1), log(1, { rating: 1 })]
    expect(retention(logs, NOW)).toBe(0.75)
    const noise = [
      log(1, { rating: 1, fsrsLog: { ...logs[0].fsrsLog, state: 1 } }),
      log(1, { rating: 1, mode: 'practice' }),
      log(40, { rating: 1 }),
    ]
    expect(retention([...logs, ...noise], NOW)).toBe(0.75)
  })

  it('null when there are no qualifying logs', () => {
    expect(retention([], NOW)).toBeNull()
    expect(retention([log(40)], NOW)).toBeNull()
  })
})

describe('forecast', () => {
  it('counts review cards per day, overdue on day 0, skipping suspended and non-review', () => {
    const today = new Date(NOW)
    const at = (plus: number, hour = 12) => {
      const t = new Date(today)
      t.setDate(t.getDate() + plus)
      t.setHours(hour, 0, 0, 0)
      return t.getTime()
    }
    const cards = [
      card(2, { due: NOW - 5 * DAY }),
      card(2, { due: NOW }),
      card(2, { due: at(1) }),
      card(2, { due: at(1, 2) }), // 02:00 tomorrow is still today's study day
      card(2, { due: at(3) }),
      card(2, { due: at(40) }),
      card(2, { due: at(1), suspended: true }),
      card(1, { due: at(1) }),
    ]
    expect(forecast(cards, NOW, 5, DS)).toEqual([3, 1, 0, 1, 0])
  })
})

describe('overloadWarning', () => {
  it('flags a spike of at least 20', () => {
    expect(overloadWarning([5, 5, 5, 40, 5, 5, 5])).toBe(true)
    expect(overloadWarning([1, 1, 1, 4, 1, 1, 1])).toBe(false)
    expect(overloadWarning([20, 20, 20, 20, 20, 20, 20])).toBe(false)
    expect(overloadWarning([])).toBe(false)
  })
})

describe('heatmap', () => {
  it('has 365 days with counts per study day', () => {
    const h = heatmap([...many(0, 3), ...many(1, 2, { mode: 'practice' }), log(400)], NOW, DS)
    expect(h.size).toBe(365)
    expect(h.get('2026-12-10')).toBe(3)
    expect(h.get('2026-12-09')).toBe(2)
    expect(h.get('2025-12-11')).toBe(0)
    expect(h.has('2025-12-10')).toBe(false)
  })
})

describe('noteStatus', () => {
  it('uses the weakest active card', () => {
    expect(noteStatus([])).toBe('new')
    expect(noteStatus([card(0), card(2, { sched: 30 })])).toBe('new')
    expect(noteStatus([card(1), card(2, { sched: 30 })])).toBe('learning')
    expect(noteStatus([card(3)])).toBe('learning')
    expect(noteStatus([card(2, { sched: 20 }), card(2, { sched: 30 })])).toBe('young')
    expect(noteStatus([card(2, { sched: 21 }), card(2, { sched: 30 })])).toBe('mature')
    expect(noteStatus([card(2, { suspended: true }), card(2, { sched: 30 })])).toBe('mature')
    expect(noteStatus([card(0, { suspended: true }), card(2, { suspended: true })])).toBe('suspended')
  })
})

const note = (id: string): Note => ({
  id, deckId: 'd', word: id, reading: id, meaning: id, tags: [], examples: [], createdAt: 0, updatedAt: 0,
})

describe('statusDistribution / topLapses', () => {
  const notes = ['a', 'b', 'c', 'd'].map(note)
  const cardsByNote = new Map<string, Card[]>([
    ['a', [card(0, { noteId: 'a' })]],
    ['b', [card(2, { noteId: 'b', sched: 40, lapses: 3 })]],
    ['c', [card(2, { noteId: 'c', sched: 5, lapses: 1 }), card(2, { noteId: 'c', sched: 5, lapses: 4 })]],
  ])

  it('counts notes per status (no cards counts as new)', () => {
    expect(statusDistribution(notes, cardsByNote)).toEqual({ new: 2, learning: 0, young: 1, mature: 1, suspended: 0 })
  })

  it('lists notes by total lapses, descending, positive only', () => {
    expect(topLapses(notes, cardsByNote, 20).map((x) => [x.note.id, x.lapses])).toEqual([['c', 5], ['b', 3]])
    expect(topLapses(notes, cardsByNote, 1)).toHaveLength(1)
  })
})

describe('newPerWeek / studyTimeToday', () => {
  it('buckets newNote logs into weeks, oldest first', () => {
    const logs = [log(0, { newNote: true }), log(5, { newNote: true }), log(8, { newNote: true }), log(20, { newNote: true }), log(3), log(100, { newNote: true })]
    const w = newPerWeek(logs, NOW, 12)
    expect(w).toHaveLength(12)
    expect(w[11]).toBe(2)
    expect(w[10]).toBe(1)
    expect(w[9]).toBe(1)
    expect(w.reduce((a, b) => a + b, 0)).toBe(4)
  })

  it('sums durations of all logs in today only', () => {
    const logs = [log(0, { durationMs: 1500 }), log(0, { durationMs: 500, mode: 'practice' }), log(1, { durationMs: 9000 })]
    expect(studyTimeToday(logs, NOW, DS)).toBe(2000)
  })
})

describe('performance', () => {
  it('handles 100k logs, 20k cards and 10k notes quickly', () => {
    const logs: ReviewLog[] = []
    for (let i = 0; i < 100_000; i++) logs.push(log(i % 500, { newNote: i % 10 === 0 }))
    const cards: Card[] = []
    const cardsByNote = new Map<string, Card[]>()
    const notes: Note[] = []
    for (let i = 0; i < 10_000; i++) {
      notes.push(note(`n${i}`))
      const cs = [card(2, { noteId: `n${i}`, due: NOW + (i % 40) * DAY, sched: i % 50, lapses: i % 4 }), card(1, { noteId: `n${i}` })]
      cards.push(...cs)
      cardsByNote.set(`n${i}`, cs)
    }
    const t0 = performance.now()
    computeStreak(logs, 5, NOW, DS)
    retention(logs, NOW)
    heatmap(logs, NOW, DS)
    newPerWeek(logs, NOW)
    studyTimeToday(logs, NOW, DS)
    forecast(cards, NOW, 30, DS)
    statusDistribution(notes, cardsByNote)
    topLapses(notes, cardsByNote)
    expect(performance.now() - t0).toBeLessThan(3000)
  })
})
