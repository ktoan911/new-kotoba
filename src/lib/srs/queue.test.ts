import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS } from '../../db/settings'
import type { Card, CardKind, Deck, FsrsState, Note, ReviewLog } from '../../db/types'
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
  word: id,
  reading: id,
  meaning: id,
  tags: [],
  examples: [],
  createdAt,
  updatedAt: createdAt,
})

const makeCard = (
  noteId: string,
  kind: CardKind,
  state: FsrsState = 0,
  due = NOW,
  extra: Partial<Card> = {},
): Card => ({
  id: `${noteId}:${kind}`,
  noteId,
  kind,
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
  direction?: QueueInput['direction']
}): QueueInput {
  return {
    cards: parts.cards,
    notes: new Map(parts.notes.map((n) => [n.id, n])),
    decks: parts.decks ?? [makeDeck('d', 'Chung')],
    logsToday: parts.logsToday ?? [],
    settings: { ...DEFAULT_SETTINGS, ...parts.settings },
    extraNew: parts.extraNew ?? 0,
    now: parts.now ?? NOW,
    deckIds: parts.deckIds ?? [],
    direction: parts.direction ?? 'mixed',
  }
}

/** `count` new notes in `deckId`, each with recognize + recall cards. */
function newNotes(prefix: string, count: number, deckId = 'd', createdFrom = 0) {
  const notes: Note[] = []
  const cards: Card[] = []
  for (let i = 0; i < count; i++) {
    const id = `${prefix}${String(i).padStart(3, '0')}`
    notes.push(makeNote(id, deckId, createdFrom + i))
    cards.push(makeCard(id, 'recognize'), makeCard(id, 'recall'))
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
    cards.push(makeCard(id, 'recognize', 2, NOW - (count - i) * MIN))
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
    expect(r.queue.every((c) => c.kind === 'recognize')).toBe(true)
    // oldest notes first
    expect(noteIdsOf(r.queue)).toEqual(notes.slice(0, 10).map((n) => n.id))
    expect(r.counts).toEqual({ new: 10, learning: 0, review: 0 })
  })

  it('new limit counts notes introduced today', () => {
    const { notes, cards } = newNotes('n', 15)
    const started = newNotes('s', 4)
    // started notes: their first card was graded today and is now Learning, due later
    const startedCards = started.notes.map((n) => makeCard(n.id, 'recognize', 1, NOW + 2 * DAY))
    const logsToday = [
      ...started.notes.map((n, i) => makeLog(`l${i}`, `${n.id}:recognize`, 'd', true)),
      // a second newNote log for the same note counts once
      makeLog('dup', 's000:recognize', 'd', true),
      // practice logs are ignored
      makeLog('p', 's001:recognize', 'd', true, { mode: 'practice' }),
    ]
    const r = buildQueue(input({ notes: [...notes, ...started.notes], cards: [...cards, ...startedCards], logsToday }))
    expect(r.counts.new).toBe(6)
  })

  it('resets at 4:00', () => {
    const { notes, cards } = newNotes('n', 15)
    const logs = Array.from({ length: 10 }, (_, i) =>
      makeLog(`l${i}`, `gone${i}:recognize`, 'd', true, { reviewedAt: t('2026-12-10T03:30:00+07:00') }),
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
    const lc = makeCard('L', 'recognize', 1, NOW - 1000)
    const r = buildQueue(input({ notes: [...rv.notes, ...nw.notes, ln], cards: [...rv.cards, ...nw.cards, lc] }))
    expect(r.queue[0]).toBe(lc)
    expect(r.counts).toEqual({ new: 1, learning: 1, review: 3 })
  })

  it('learning and relearning cards due now are sorted by due', () => {
    const notes = [makeNote('a', 'd', 0), makeNote('b', 'd', 1), makeNote('c', 'd', 2)]
    const cards = [
      makeCard('a', 'recognize', 1, NOW - 1000),
      makeCard('b', 'recognize', 3, NOW - 5000),
      makeCard('c', 'recognize', 1, NOW + 1000),
    ]
    const r = buildQueue(input({ notes, cards }))
    expect(noteIdsOf(r.queue)).toEqual(['b', 'a'])
    expect(r.nextLearningDue).toBe(NOW + 1000)
  })

  it('learn ahead 20 min', () => {
    const notes = [makeNote('a', 'd', 0)]
    const soon = makeCard('a', 'recognize', 1, NOW + 15 * MIN)
    const r1 = buildQueue(input({ notes, cards: [soon] }))
    expect(r1.queue).toEqual([soon])
    expect(r1.counts).toEqual({ new: 0, learning: 1, review: 0 })
    expect(r1.nextLearningDue).toBeUndefined()

    const later = makeCard('a', 'recognize', 1, NOW + 25 * MIN)
    const r2 = buildQueue(input({ notes, cards: [later] }))
    expect(r2.queue).toEqual([])
    expect(r2.nextLearningDue).toBe(NOW + 25 * MIN)
  })

  it('does not learn ahead while other cards are available', () => {
    const rv = reviewNotes('r', 1)
    const ln = makeNote('L', 'd', -5000)
    const lc = makeCard('L', 'recognize', 1, NOW + 5 * MIN)
    const r = buildQueue(input({ notes: [...rv.notes, ln], cards: [...rv.cards, lc] }))
    expect(noteIdsOf(r.queue)).toEqual(['r0'])
    expect(r.nextLearningDue).toBe(NOW + 5 * MIN)
  })
})

describe('buildQueue — review group', () => {
  it('includes Review cards due before the next day start only', () => {
    const notes = [makeNote('a', 'd', 0), makeNote('b', 'd', 1)]
    const cards = [
      makeCard('a', 'recognize', 2, t('2026-12-11T03:59:00+07:00')),
      makeCard('b', 'recognize', 2, t('2026-12-11T04:00:00+07:00')),
    ]
    expect(noteIdsOf(buildQueue(input({ notes, cards })).queue)).toEqual(['a'])
  })

  it('New cards of a started note join the review group, not the new limit', () => {
    const notes = [makeNote('a', 'd', 0)]
    const recall = makeCard('a', 'recall', 0, NOW - 10 * MIN)
    const cards = [makeCard('a', 'recognize', 2, NOW + 3 * DAY), recall]
    const r = buildQueue(input({ notes, cards, settings: { newPerDay: 0 } }))
    expect(r.queue).toEqual([recall])
    expect(r.counts).toEqual({ new: 0, learning: 0, review: 1 })
  })

  it('review cap subtracts today’s non-new reviews', () => {
    const rv = reviewNotes('r', 6)
    const logs = [makeLog('l1', 'x', 'd', false), makeLog('l2', 'y', 'd', false), makeLog('l3', 'z', 'd', true)]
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
      makeCard('a', 'recognize', 2, NOW - MIN, { suspended: true }),
      makeCard('b', 'recognize', 2, NOW - MIN, { buriedUntil: NOW + DAY }),
      makeCard('c', 'recognize', 2, NOW - MIN, { buriedUntil: NOW - 1 }),
      makeCard('e', 'recognize', 1, NOW - MIN, { suspended: true }),
    ]
    expect(noteIdsOf(buildQueue(input({ notes, cards })).queue)).toEqual(['c'])
  })

  it('a new note whose recognize card is buried offers its recall card', () => {
    const notes = [makeNote('a', 'd', 0)]
    const recall = makeCard('a', 'recall')
    const cards = [makeCard('a', 'recognize', 0, NOW, { buriedUntil: NOW + DAY }), recall]
    expect(buildQueue(input({ notes, cards })).queue).toEqual([recall])
  })

  it('direction vi-ja only recall', () => {
    const { notes, cards } = newNotes('n', 3)
    const kn = makeNote('k', 'd', 10)
    const kc = makeCard('k', 'kanjiReadings')
    const r = buildQueue(input({ notes: [...notes, kn], cards: [...cards, kc], direction: 'vi-ja' }))
    expect(r.queue).toHaveLength(3)
    expect(r.queue.every((c) => c.kind === 'recall')).toBe(true)
  })

  it('direction ja-vi keeps recognize and kanjiReadings', () => {
    const { notes, cards } = newNotes('n', 2)
    const kn = makeNote('k', 'd', 10)
    const kc = makeCard('k', 'kanjiReadings')
    const r = buildQueue(input({ notes: [...notes, kn], cards: [...cards, kc], direction: 'ja-vi' }))
    expect(r.queue.map((c) => c.kind)).toEqual(['recognize', 'recognize', 'kanjiReadings'])
  })

  it('disabled kinds are excluded but kanjiReadings is always on', () => {
    const { notes, cards } = newNotes('n', 2)
    const kn = makeNote('k', 'd', 10)
    const kc = makeCard('k', 'kanjiReadings')
    const r = buildQueue(input({ notes: [...notes, kn], cards: [...cards, kc], settings: { enabledKinds: ['recall'] } }))
    expect(r.queue.map((c) => c.kind)).toEqual(['recall', 'recall', 'kanjiReadings'])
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
  it('handles 10.000 notes × 2 cards in under 100 ms', () => {
    const notes: Note[] = []
    const cards: Card[] = []
    for (let i = 0; i < 10_000; i++) {
      const id = `p${i}`
      notes.push(makeNote(id, 'd', i))
      const state = (i % 4) as FsrsState
      const due = NOW + ((i % 7) - 3) * DAY
      cards.push(makeCard(id, 'recognize', state, due), makeCard(id, 'recall', state === 0 ? 0 : 2, due + MIN))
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
