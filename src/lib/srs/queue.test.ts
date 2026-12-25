import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS } from '../../db/settings'
import type { Card, Deck, FsrsState, Note, ReviewLog } from '../../db/types'
import { buildQueue, newLimitRemaining, type QueueInput } from './queue'

const t = (s: string) => new Date(s).getTime()
const NOW = t('2026-12-10T10:00:00+07:00')
const MIN = 60_000
const DAY = 86_400_000

const makeDeck = (id: string, name: string, parentId?: string, extra: Partial<Deck> = {}): Deck => ({
  id,
  name,
  parentId,
  archived: false,
  createdAt: 0,
  ...extra,
})

const makeNote = (id: string, deckId: string, createdAt: number): Note => ({
  id,
  deckId,
  front: id,
  back: id,
  tags: [],
  createdAt,
  updatedAt: createdAt,
})

const makeCard = (noteId: string, state: FsrsState = 0, due = NOW, extra: Partial<Card> = {}): Card => ({
  id: `${noteId}:c`,
  noteId,
  fsrs: {
    due,
    stability: 0,
    difficulty: 0,
    scheduled_days: 0,
    learning_steps: 0,
    reps: state === 0 ? 0 : 1,
    lapses: 0,
    state,
  },
  suspended: false,
  ...extra,
})

const makeLog = (id: string, cardId: string, deckId: string, newNote: boolean, extra: Partial<ReviewLog> = {}): ReviewLog => ({
  id,
  cardId,
  rating: 3,
  reviewedAt: NOW - 30 * MIN,
  durationMs: 1000,
  mode: 'srs',
  fsrsLog: { rating: 3, state: 0, due: NOW, stability: 0, difficulty: 0, scheduled_days: 0, learning_steps: 0, review: NOW },
  newNote: newNote || undefined,
  deckId,
  ...extra,
})

/** Builds a QueueInput; `notes`/`cards` are plain arrays for convenience. */
function input(parts: {
  notes: Note[]
  cards: Card[]
  decks?: Deck[]
  logsToday?: ReviewLog[]
  settings?: Partial<QueueInput['settings']>
  extraNew?: number
  now?: number
  deckIds?: string[]
}): QueueInput {
  return {
    cards: parts.cards,
    notes: new Map(parts.notes.map((n) => [n.id, n])),
    decks: parts.decks ?? [makeDeck('d', 'Chung')],
    logsToday: parts.logsToday ?? [],
    // By due time here, unless a test turns the mixing on.
    settings: { ...DEFAULT_SETTINGS, shuffleReviews: false, ...parts.settings },
    extraNew: parts.extraNew ?? 0,
    now: parts.now ?? NOW,
    deckIds: parts.deckIds ?? [],
  }
}

/** `count` new notes in `deckId`, each with its card. */
function newNotes(prefix: string, count: number, deckId = 'd', createdFrom = 0) {
  const notes: Note[] = []
  const cards: Card[] = []
  for (let i = 0; i < count; i++) {
    const id = `${prefix}${String(i).padStart(3, '0')}`
    notes.push(makeNote(id, deckId, createdFrom + i))
    cards.push(makeCard(id))
  }
  return { notes, cards }
}

/** `count` started notes in `deckId` with a Review card due today. */
function reviewNotes(prefix: string, count: number, deckId = 'd') {
  const notes: Note[] = []
  const cards: Card[] = []
  for (let i = 0; i < count; i++) {
    const id = `${prefix}${i}`
    notes.push(makeNote(id, deckId, -1000 + i))
    cards.push(makeCard(id, 2, NOW - (count - i) * MIN))
  }
  return { notes, cards }
}

const noteIdsOf = (cards: Card[]) => cards.map((c) => c.noteId)

describe('buildQueue — new limit', () => {
  it('respects new limit', () => {
    const { notes, cards } = newNotes('n', 15)
    const r = buildQueue(input({ notes, cards, settings: { newPerDay: 10 } }))
    expect(r.queue).toHaveLength(10)
    expect(new Set(noteIdsOf(r.queue)).size).toBe(10)
    // oldest notes first
    expect(noteIdsOf(r.queue)).toEqual(notes.slice(0, 10).map((n) => n.id))
    expect(r.counts).toEqual({ new: 10, learning: 0, review: 0 })
  })

  it('new limit counts notes introduced today', () => {
    const { notes, cards } = newNotes('n', 15)
    const started = newNotes('s', 4)
    // started notes: their first card was graded today and is now Learning, due later
    const startedCards = started.notes.map((n) => makeCard(n.id, 1, NOW + 2 * DAY))
    const logsToday = [
      ...started.notes.map((n, i) => makeLog(`l${i}`, `${n.id}:c`, 'd', true)),
      // a second newNote log for the same note counts once
      makeLog('dup', 's000:c', 'd', true),
      // practice logs are ignored
      makeLog('p', 's001:c', 'd', true, { mode: 'practice' }),
    ]
    const r = buildQueue(input({ notes: [...notes, ...started.notes], cards: [...cards, ...startedCards], logsToday }))
    expect(r.counts.new).toBe(6)
  })

  it('resets at 4:00', () => {
    const { notes, cards } = newNotes('n', 15)
    const logs = Array.from({ length: 10 }, (_, i) =>
      makeLog(`l${i}`, `gone${i}:c`, 'd', true, { reviewedAt: t('2026-12-10T03:30:00+07:00') }),
    )
    const before = buildQueue(input({ notes, cards, logsToday: logs, now: t('2026-12-10T03:50:00+07:00') }))
    expect(before.counts.new).toBe(0)
    const after = buildQueue(input({ notes, cards, logsToday: [], now: t('2026-12-10T04:05:00+07:00') }))
    expect(after.counts.new).toBe(10)
  })

  it('extra new', () => {
    const { notes, cards } = newNotes('n', 20)
    const r = buildQueue(input({ notes, cards, extraNew: 5 }))
    expect(r.counts.new).toBe(15)
  })

  it('newNote logs never push the limit below zero', () => {
    const { notes, cards } = newNotes('n', 3)
    const logs = Array.from({ length: 12 }, (_, i) => makeLog(`l${i}`, `gone${i}`, 'd', true))
    const r = buildQueue(input({ notes, cards, logsToday: logs, extraNew: 1 }))
    expect(r.counts.new).toBe(0)
  })
})

describe('buildQueue — deck tree', () => {
  const decks = [makeDeck('n3', 'N3', undefined, { newPerDay: 3 }), makeDeck('bai5', 'Bài 5', 'n3'), makeDeck('bai6', 'Bài 6', 'n3')]

  it('deck limit nested', () => {
    const a = newNotes('a', 5, 'n3', 0)
    const b = newNotes('b', 5, 'bai5', 100)
    const notes = [...a.notes, ...b.notes]
    const cards = [...a.cards, ...b.cards]
    const whole = buildQueue(input({ notes, cards, decks, deckIds: ['n3'] }))
    expect(whole.counts.new).toBe(3)
    const child = buildQueue(input({ notes, cards, decks, deckIds: ['bai5'] }))
    expect(child.counts.new).toBe(3)
    expect(child.queue.every((c) => c.noteId.startsWith('b'))).toBe(true)
  })

  it('parent limit counts new words introduced today anywhere in its subtree', () => {
    const b = newNotes('b', 5, 'bai5')
    const logs = [makeLog('l1', 'x1', 'bai6', true), makeLog('l2', 'x2', 'bai6', true)]
    const r = buildQueue(input({ notes: b.notes, cards: b.cards, decks, logsToday: logs, deckIds: ['bai5'] }))
    expect(r.counts.new).toBe(1)
    expect(newLimitRemaining(input({ notes: b.notes, cards: b.cards, decks, logsToday: logs }), 'bai5')).toBe(1)
  })

  it('extraNew is added to every deck limit', () => {
    const b = newNotes('b', 10, 'bai5')
    const r = buildQueue(input({ notes: b.notes, cards: b.cards, decks, extraNew: 2, deckIds: ['bai5'] }))
    expect(r.counts.new).toBe(5)
  })

  it('a stricter child limit stays inside the parent limit', () => {
    const tree = [decks[0], makeDeck('bai5', 'Bài 5', 'n3', { newPerDay: 1 }), decks[2]]
    const b = newNotes('b', 5, 'bai5', 0)
    const c = newNotes('c', 5, 'bai6', 100)
    const r = buildQueue(input({ notes: [...b.notes, ...c.notes], cards: [...b.cards, ...c.cards], decks: tree }))
    expect(noteIdsOf(r.queue)).toEqual(['b000', 'c000', 'c001'])
  })

  it('global limit applies on top of deck limits', () => {
    const b = newNotes('b', 5, 'bai5')
    const r = buildQueue(input({ notes: b.notes, cards: b.cards, decks, settings: { newPerDay: 2 } }))
    expect(r.counts.new).toBe(2)
  })

  it('child deck only', () => {
    const b = newNotes('b', 2, 'bai5')
    const c = newNotes('c', 2, 'bai6')
    const notes = [...b.notes, ...c.notes]
    const cards = [...b.cards, ...c.cards]
    const flat = [makeDeck('n3', 'N3'), decks[1], decks[2]]
    const only5 = buildQueue(input({ notes, cards, decks: flat, deckIds: ['bai5'] }))
    expect(noteIdsOf(only5.queue)).toEqual(['b000', 'b001'])
    const all = buildQueue(input({ notes, cards, decks: flat, deckIds: ['n3'] }))
    expect(new Set(noteIdsOf(all.queue))).toEqual(new Set(['b000', 'b001', 'c000', 'c001']))
  })

  it('archived deck excluded', () => {
    const tree = [makeDeck('n3', 'N3'), makeDeck('bai5', 'Bài 5', 'n3', { archived: true }), makeDeck('bai6', 'Bài 6', 'n3')]
    const b = newNotes('b', 2, 'bai5')
    const c = newNotes('c', 2, 'bai6')
    const notes = [...b.notes, ...c.notes]
    const cards = [...b.cards, ...c.cards]
    expect(noteIdsOf(buildQueue(input({ notes, cards, decks: tree, deckIds: ['n3'] })).queue)).toEqual(['c000', 'c001'])
    expect(noteIdsOf(buildQueue(input({ notes, cards, decks: tree })).queue)).toEqual(['c000', 'c001'])
    expect(buildQueue(input({ notes, cards, decks: tree, deckIds: ['bai5'] })).queue).toEqual([])
  })
})

describe('buildQueue — order', () => {
  const pattern = (cards: Card[], newIds: Set<string>) =>
    cards.map((c) => (c.fsrs.state === 1 || c.fsrs.state === 3 ? 'L' : newIds.has(c.noteId) ? 'N' : 'R')).join(' ')

  it('interleave 3:1', () => {
    const rv = reviewNotes('r', 6)
    const nw = newNotes('n', 2)
    const r = buildQueue(input({ notes: [...rv.notes, ...nw.notes], cards: [...rv.cards, ...nw.cards] }))
    expect(pattern(r.queue, new Set(nw.notes.map((n) => n.id)))).toBe('R R R N R R R N')
    // reviews sorted by due
    expect(noteIdsOf(r.queue.filter((c) => c.fsrs.state === 2))).toEqual(rv.notes.map((n) => n.id))
  })

  it('remaining new cards follow once reviews run out, and vice versa', () => {
    const rv = reviewNotes('r', 2)
    const nw = newNotes('n', 3)
    const newIds = new Set(nw.notes.map((n) => n.id))
    const r1 = buildQueue(input({ notes: [...rv.notes, ...nw.notes], cards: [...rv.cards, ...nw.cards] }))
    expect(pattern(r1.queue, newIds)).toBe('R R N N N')
    const rv2 = reviewNotes('r', 5)
    const nw2 = newNotes('n', 1)
    const r2 = buildQueue(input({ notes: [...rv2.notes, ...nw2.notes], cards: [...rv2.cards, ...nw2.cards] }))
    expect(pattern(r2.queue, new Set(['n000']))).toBe('R R R N R R')
  })

  it('learning first', () => {
    const rv = reviewNotes('r', 3)
    const nw = newNotes('n', 1)
    const ln = makeNote('L', 'd', -5000)
    const lc = makeCard('L', 1, NOW - 1000)
    const r = buildQueue(input({ notes: [...rv.notes, ...nw.notes, ln], cards: [...rv.cards, ...nw.cards, lc] }))
    expect(r.queue[0]).toBe(lc)
    expect(r.counts).toEqual({ new: 1, learning: 1, review: 3 })
  })

  it('learning and relearning cards due now are sorted by due', () => {
    const notes = [makeNote('a', 'd', 0), makeNote('b', 'd', 1), makeNote('c', 'd', 2)]
    const cards = [
      makeCard('a', 1, NOW - 1000),
      makeCard('b', 3, NOW - 5000),
      makeCard('c', 1, NOW + 1000),
    ]
    const r = buildQueue(input({ notes, cards }))
    expect(noteIdsOf(r.queue)).toEqual(['b', 'a'])
    expect(r.nextLearningDue).toBe(NOW + 1000)
  })

  it('learn ahead 20 min', () => {
    const notes = [makeNote('a', 'd', 0)]
    const soon = makeCard('a', 1, NOW + 15 * MIN)
    const r1 = buildQueue(input({ notes, cards: [soon] }))
    expect(r1.queue).toEqual([soon])
    expect(r1.counts).toEqual({ new: 0, learning: 1, review: 0 })
    expect(r1.nextLearningDue).toBeUndefined()

    const later = makeCard('a', 1, NOW + 25 * MIN)
    const r2 = buildQueue(input({ notes, cards: [later] }))
    expect(r2.queue).toEqual([])
    expect(r2.nextLearningDue).toBe(NOW + 25 * MIN)
  })

  it('does not learn ahead while other cards are available', () => {
    const rv = reviewNotes('r', 1)
    const ln = makeNote('L', 'd', -5000)
    const lc = makeCard('L', 1, NOW + 5 * MIN)
    const r = buildQueue(input({ notes: [...rv.notes, ln], cards: [...rv.cards, lc] }))
    expect(noteIdsOf(r.queue)).toEqual(['r0'])
    expect(r.nextLearningDue).toBe(NOW + 5 * MIN)
  })
})

describe('buildQueue — review group', () => {
  it('includes Review cards due before the next day start only', () => {
    const notes = [makeNote('a', 'd', 0), makeNote('b', 'd', 1)]
    const cards = [
      makeCard('a', 2, t('2026-12-11T03:59:00+07:00')),
      makeCard('b', 2, t('2026-12-11T04:00:00+07:00')),
    ]
    expect(noteIdsOf(buildQueue(input({ notes, cards })).queue)).toEqual(['a'])
  })

  it('review cap subtracts today’s answers to Review cards only', () => {
    const rv = reviewNotes('r', 6)
    const review = (id: string, cardId: string) =>
      makeLog(id, cardId, 'd', false, { fsrsLog: { rating: 3, state: 2, due: NOW, stability: 5, difficulty: 5, scheduled_days: 5, learning_steps: 0, review: NOW } })
    const step = (id: string, cardId: string, state: 1 | 3) =>
      makeLog(id, cardId, 'd', false, { fsrsLog: { rating: 3, state, due: NOW, stability: 1, difficulty: 5, scheduled_days: 0, learning_steps: 1, review: NOW } })
    // Two reviews, a new word introduced, then its learning step and a relapsed card's relearning step.
    const logs = [review('l1', 'x'), review('l2', 'y'), makeLog('l3', 'z', 'd', true), step('l4', 'z', 1), step('l5', 'y', 3)]
    const r = buildQueue(input({ notes: rv.notes, cards: rv.cards, logsToday: logs, settings: { maxReviewsPerDay: 5 } }))
    expect(noteIdsOf(r.queue)).toEqual(['r0', 'r1', 'r2'])
    const over = buildQueue(
      input({ notes: rv.notes, cards: rv.cards, logsToday: logs, settings: { maxReviewsPerDay: 1 } }),
    )
    expect(over.queue).toEqual([])
  })
})

describe('buildQueue — filters', () => {
  it('buried and suspended excluded', () => {
    const notes = [makeNote('a', 'd', 0), makeNote('b', 'd', 1), makeNote('c', 'd', 2), makeNote('e', 'd', 3)]
    const cards = [
      makeCard('a', 2, NOW - MIN, { suspended: true }),
      makeCard('b', 2, NOW - MIN, { buriedUntil: NOW + DAY }),
      makeCard('c', 2, NOW - MIN, { buriedUntil: NOW - 1 }),
      makeCard('e', 1, NOW - MIN, { suspended: true }),
    ]
    expect(noteIdsOf(buildQueue(input({ notes, cards })).queue)).toEqual(['c'])
  })
})

describe('newLimitRemaining', () => {
  it('is the tightest of the global and ancestor limits, plus extraNew', () => {
    const decks = [makeDeck('n3', 'N3', undefined, { newPerDay: 4 }), makeDeck('bai5', 'Bài 5', 'n3')]
    const logs = [makeLog('l1', 'x', 'bai5', true)]
    const base = input({ notes: [], cards: [], decks, logsToday: logs })
    expect(newLimitRemaining(base, 'bai5')).toBe(3)
    expect(newLimitRemaining({ ...base, extraNew: 5 }, 'bai5')).toBe(8)
    expect(newLimitRemaining({ ...base, settings: { ...base.settings, newPerDay: 2 } }, 'bai5')).toBe(1)
  })
})

describe('buildQueue — perf', () => {
  it('handles 10.000 notes in under 100 ms', () => {
    const notes: Note[] = []
    const cards: Card[] = []
    for (let i = 0; i < 10_000; i++) {
      const id = `p${i}`
      notes.push(makeNote(id, 'd', i))
      const state = (i % 4) as FsrsState
      const due = NOW + ((i % 7) - 3) * DAY
      cards.push(makeCard(id, state, due))
    }
    const inp = input({ notes, cards })
    buildQueue(inp) // warm-up
    const start = performance.now()
    const r = buildQueue(inp)
    const elapsed = performance.now() - start
    expect(r.queue.length).toBeGreaterThan(0)
    expect(elapsed).toBeLessThan(100)
  })
})

describe('buildQueue — Lộ trình học', () => {
  it("gives exactly today's planned new words, past the limits, and keeps the reviews", () => {
    const fresh = newNotes('n', 30)
    const due = reviewNotes('r', 2)
    const planNew = new Set(['n020', 'n003', 'n011', 'n025', 'n007', 'n015', 'n001', 'n029', 'n018', 'n022', 'n013', 'n009'])
    const r = buildQueue({
      ...input({ notes: [...fresh.notes, ...due.notes], cards: [...fresh.cards, ...due.cards], settings: { newPerDay: 5 } }),
      planNew,
    })
    const news = r.queue.filter((c) => c.fsrs.state === 0)
    expect(new Set(noteIdsOf(news))).toEqual(planNew)
    expect(r.counts).toMatchObject({ new: 12, review: 2 })
  })

  it('a practice day (nothing planned) has no new words, but "Học thêm" can add some', () => {
    const fresh = newNotes('n', 10)
    const r = buildQueue({ ...input(fresh), planNew: new Set() })
    expect(r.counts.new).toBe(0)
    expect(r.unseenNew).toBe(10)
    const more = buildQueue({ ...input({ ...fresh, extraNew: 4 }), planNew: new Set() })
    expect(noteIdsOf(more.queue)).toEqual(['n000', 'n001', 'n002', 'n003'])
    expect(more.unseenNew).toBe(6)
  })
})

describe('buildQueue — Trộn thứ tự thẻ ôn', () => {
  it('mixes the same due reviews in a day-stable order, and keeps new words in order', () => {
    const rv = reviewNotes('r', 12)
    const fresh = newNotes('n', 3)
    const all = { notes: [...rv.notes, ...fresh.notes], cards: [...rv.cards, ...fresh.cards] }
    const byDue = buildQueue(input(all))
    const mixed = buildQueue(input({ ...all, settings: { shuffleReviews: true } }))
    const reviewsOf = (q: typeof byDue) => noteIdsOf(q.queue.filter((c) => c.fsrs.state !== 0))
    expect(new Set(reviewsOf(mixed))).toEqual(new Set(reviewsOf(byDue)))
    expect(reviewsOf(mixed)).not.toEqual(reviewsOf(byDue))
    expect(noteIdsOf(mixed.queue.filter((c) => c.fsrs.state === 0))).toEqual(['n000', 'n001', 'n002'])
    // Answering one keeps the others' order.
    const first = mixed.queue.find((c) => c.fsrs.state !== 0)!
    const rest = buildQueue(input({ ...all, cards: all.cards.filter((c) => c.id !== first.id), settings: { shuffleReviews: true } }))
    expect(reviewsOf(rest)).toEqual(reviewsOf(mixed).filter((id) => id !== first.noteId))
  })
})
