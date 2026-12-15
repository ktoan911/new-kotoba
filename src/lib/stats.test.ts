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
  reviewsToday,
  topLapses,
  weakWords,
} from './stats'
import type { Card, Deck, FsrsState, Note, ReviewLog } from '../db/types'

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
  id, deckId: 'd', front: id, back: id, tags: [], createdAt: 0, updatedAt: 0,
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
    weakWords({ logs, cards, notes, decks: [{ id: 'd', name: 'd', archived: false, createdAt: 0 }], now: NOW, dayStartsAt: DS })
    reviewsToday(logs, NOW, DS)
    expect(performance.now() - t0).toBeLessThan(3000)
  })
})

describe('weakWords', () => {
  const AGAIN = { rating: 1 as const }
  const deck = (id: string, over: Partial<Deck> = {}): Deck => ({ id, name: id, archived: false, createdAt: 0, ...over })
  const decks = [deck('d')]
  const noteIn = (id: string, deckId = 'd'): Note => ({ ...note(id), deckId })
  /** A Review card `c-<noteId>` of note `noteId`. */
  const cardOf = (noteId: string, over: Partial<Card['fsrs']> & { suspended?: boolean; buriedUntil?: number } = {}): Card => {
    const { suspended, buriedUntil, ...fsrs } = over
    return { ...card(2, { noteId, suspended }), id: `c-${noteId}`, buriedUntil, fsrs: { ...card(2).fsrs, ...fsrs } }
  }
  // NOW is 10:00, so today's answers default to 9:00
  const on = (noteId: string, daysAgo: number, over: Partial<ReviewLog> = {}, hour = daysAgo === 0 ? 9 : 12) =>
    log(daysAgo, { cardId: `c-${noteId}`, ...over }, hour)
  const run = (logs: ReviewLog[], cards: Card[], notes: Note[], ds = decks, limit?: number) =>
    weakWords({ logs, cards, notes, decks: ds, now: NOW, dayStartsAt: DS }, limit)
  const ids = (rows: { note: Note }[]) => rows.map((r) => r.note.id)

  it('ranks Again on more study days above more Again presses in one day', () => {
    const notes = [noteIn('a'), noteIn('b')]
    const cards = [cardOf('a'), cardOf('b')]
    const logs = [on('a', 1, AGAIN), on('a', 1, AGAIN), on('a', 1, AGAIN), on('b', 1, AGAIN), on('b', 3, AGAIN)]
    expect(ids(run(logs, cards, notes))).toEqual(['b', 'a'])
  })

  it('breaks ties by lapses, then lower stability, then card id', () => {
    const notes = ['a', 'b', 'c', 'd'].map((n) => noteIn(n))
    const cards = [
      cardOf('a', { lapses: 1, stability: 5 }),
      cardOf('b', { lapses: 2, stability: 9 }),
      cardOf('c', { lapses: 1, stability: 2 }),
      cardOf('d', { lapses: 1, stability: 2 }),
    ]
    const logs = ['a', 'b', 'c', 'd'].map((n) => on(n, 0, AGAIN))
    expect(ids(run(logs, cards, notes))).toEqual(['b', 'c', 'd', 'a'])
  })

  it('counts every SRS answer of the window and Again days by study day', () => {
    const notes = [noteIn('a')]
    // 2026-12-09 03:00 belongs to the study day of 12-08 when days start at 4:00
    const logs = [on('a', 1, AGAIN, 12), on('a', 1, AGAIN, 3), on('a', 2, {}, 12), on('a', 0, {}, 9)]
    expect(run(logs, [cardOf('a')], notes)).toEqual([
      { note: notes[0], cardId: 'c-a', again: 2, total: 4, againDays: 2 },
    ])
  })

  it('keeps 30 study days including today', () => {
    const notes = [noteIn('in'), noteIn('edge'), noteIn('out'), noteIn('early')]
    const cards = notes.map((n) => cardOf(n.id))
    const edge = new Date(NOW)
    edge.setDate(edge.getDate() - 29)
    edge.setHours(DS, 0, 0, 0) // the first moment of the window
    const logs = [
      on('in', 29, AGAIN, 12),
      { ...on('edge', 0, AGAIN), reviewedAt: edge.getTime() },
      { ...on('early', 0, AGAIN), reviewedAt: edge.getTime() - 1 },
      on('out', 30, AGAIN, 12),
    ]
    expect(ids(run(logs, cards, notes)).sort()).toEqual(['edge', 'in'])
  })

  it('leaves out practice and future logs, suspended, New and orphan cards, archived decks', () => {
    const ds = [deck('d'), deck('arch', { archived: true }), deck('under', { parentId: 'arch' })]
    const notes = [noteIn('ok'), noteIn('prac'), noteIn('fut'), noteIn('susp'), noteIn('new'), noteIn('a1', 'arch'), noteIn('a2', 'under'), noteIn('gone', 'nodeck')]
    const cards = [
      cardOf('ok'), cardOf('prac'), cardOf('fut'), cardOf('susp', { suspended: true }), cardOf('new', { state: 0 }),
      cardOf('a1'), cardOf('a2'), cardOf('gone'), cardOf('nonote'),
    ]
    const logs = [
      on('ok', 0, AGAIN), on('prac', 0, { ...AGAIN, mode: 'practice' }), { ...on('fut', 0, AGAIN), reviewedAt: NOW + 1000 },
      on('susp', 0, AGAIN), on('new', 0, AGAIN), on('a1', 0, AGAIN), on('a2', 0, AGAIN), on('gone', 0, AGAIN),
      on('nocard', 0, AGAIN), on('nonote', 0, AGAIN),
    ]
    expect(ids(run(logs, cards, notes, ds))).toEqual(['ok'])
  })

  it('keeps a buried card and only words with at least one Again', () => {
    const notes = [noteIn('bur'), noteIn('good')]
    const cards = [cardOf('bur', { buriedUntil: NOW + DAY }), cardOf('good')]
    expect(ids(run([on('bur', 0, AGAIN), on('good', 0)], cards, notes))).toEqual(['bur'])
  })

  it('gives one row per note, its best-ranked card, and stops at the limit', () => {
    const notes = [noteIn('a'), noteIn('b'), noteIn('c')]
    const second: Card = { ...cardOf('a'), id: 'c-a2' }
    const cards = [cardOf('a'), second, cardOf('b'), cardOf('c')]
    const logs = [on('a', 0, AGAIN), log(0, { cardId: 'c-a2', ...AGAIN }, 9), log(2, { cardId: 'c-a2', ...AGAIN }), on('b', 0, AGAIN), on('c', 0, AGAIN)]
    const rows = run(logs, cards, notes)
    expect(rows.map((r) => [r.note.id, r.cardId])).toEqual([['a', 'c-a2'], ['b', 'c-b'], ['c', 'c-c']])
    expect(run(logs, cards, notes, decks, 2)).toHaveLength(2)
  })
})

describe('reviewsToday', () => {
  it('counts the SRS answers of the current study day only', () => {
    const logs = [log(0, {}, 5), log(0, {}, 9), log(0, { mode: 'practice' }, 9), log(0, {}, 3), log(1, {}, 12), log(0, {}, 11)]
    expect(reviewsToday(logs, NOW, DS)).toBe(2) // 11:00 is after NOW (10:00)
  })
})
