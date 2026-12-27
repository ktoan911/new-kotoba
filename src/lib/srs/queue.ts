import type { Card, Deck, Note, ReviewLog, Settings } from '../../db/types'
import { subtreeIds } from '../decks'
import { starredOnlyDeckIds, starredReviewToday } from '../starred'
import { dayKey, nextDayStart } from './day'
import { NewLimits, reviewLimitRemaining } from './queueLimits'

/** Daily study queue (TK §7.3–7.4): one card per note. Pure: all data comes in through `QueueInput`. */

/** The fields of a note the queue needs: which deck it is in, and its age for the order of new words. */
export type NoteRef = Pick<Note, 'id' | 'deckId' | 'createdAt'>

export interface QueueInput {
  cards: Card[]
  notes: Map<string, NoteRef>
  decks: Deck[]
  /** SRS logs of the current study day (the caller filters by day). */
  logsToday: ReviewLog[]
  settings: Settings
  extraNew: number
  now: number
  /** empty = all decks */
  deckIds: string[]
  /**
   * Ids of the starred notes. In a deck in "Chỉ học từ gắn sao" only these are studied, and all of them every
   * day: their new cards skip the new-word limits, their review cards come up whatever their due date
   * (once a day) and skip the review limit.
   */
  starred?: ReadonlySet<string>
  /**
   * Lộ trình học (one deck studied on its own, its plan on): the note ids today's plan gives as new words.
   * These come up as new, all of them, past the new-word limits (none once the deck has no new word left); other new words
   * only through "Học thêm" (`extraNew`).
   */
  planNew?: ReadonlySet<string>
}

export interface QueueCounts {
  new: number
  learning: number
  review: number
}

export interface QueueResult {
  queue: Card[]
  counts: QueueCounts
  nextLearningDue?: number
  /** Cards of the queue counted as New (the rest are Learning by state, or Review). */
  newIds: ReadonlySet<string>
  /** New cards in scope left out by today's limits ("Học thêm 10 từ mới" can bring them in). */
  unseenNew: number
}

const LEARN_AHEAD_MS = 20 * 60_000
const REVIEWS_PER_NEW = 3

const isLearning = (c: Card) => c.fsrs.state === 1 || c.fsrs.state === 3

const cardIndex = (cards: Card[]) => new Map(cards.map((c) => [c.id, c]))

const newLimits = (input: QueueInput) =>
  new NewLimits(input.decks, input.logsToday, input.settings, input.extraNew, cardIndex(input.cards))

/** How many new words a note in `deckId` may still introduce today. */
export function newLimitRemaining(input: QueueInput, deckId: string): number {
  return newLimits(input).remaining(deckId)
}

function selectedDecks(decks: Deck[], deckIds: string[]): Set<string> {
  if (deckIds.length > 0) return subtreeIds(decks, deckIds)
  const ids = new Set(decks.map((d) => d.id))
  const roots = decks.filter((d) => d.parentId === undefined || !ids.has(d.parentId)).map((d) => d.id)
  return subtreeIds(decks, roots)
}

/** FNV-1a, 32 bits: a stable number for a string. */
function hash(s: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

/**
 * "Trộn thứ tự thẻ ôn": the day's reviews in an order mixed by the day (`seed`) and each card's id, so it stays
 * the same all day while cards are answered; no seed keeps them as they are (by due time). Which cards are due
 * is decided before: only their order changes.
 */
export function mixReviews(cards: Card[], seed: string | undefined): Card[] {
  if (seed === undefined) return cards
  return cards
    .map((c) => ({ c, k: hash(`${seed}:${c.id}`) }))
    .sort((a, b) => a.k - b.k || (a.c.id < b.c.id ? -1 : 1))
    .map((x) => x.c)
}

export function buildQueue(input: QueueInput): QueueResult {
  const { cards, notes, decks, settings, now } = input
  const allowedDecks = selectedDecks(decks, input.deckIds)
  const dayEnd = nextDayStart(now, settings.dayStartsAt)
  const starredOnly = starredOnlyDeckIds(decks, now)

  const learning: Card[] = []
  const reviews: Card[] = []
  const newCandidates: { card: Card; note: NoteRef }[] = []
  // "Chỉ học từ gắn sao": every starred word, past the limits (see `QueueInput.starred`).
  const starredReviews: Card[] = []
  const starredNew: { card: Card; note: NoteRef }[] = []
  const plannedNew: { card: Card; note: NoteRef }[] = []
  for (const c of cards) {
    if (c.suspended || (c.buriedUntil !== undefined && c.buriedUntil > now)) continue
    const note = notes.get(c.noteId)
    if (!note || !allowedDecks.has(note.deckId)) continue
    const starredMode = starredOnly.has(note.deckId)
    if (starredMode && !input.starred?.has(note.id)) continue
    if (c.fsrs.state === 0) {
      if (input.planNew?.has(note.id)) plannedNew.push({ card: c, note })
      else (starredMode ? starredNew : newCandidates).push({ card: c, note })
    }
    else if (isLearning(c)) learning.push(c)
    else if (starredMode) {
      if (c.fsrs.due < dayEnd || starredReviewToday(c.fsrs.last_review, now, settings.dayStartsAt)) starredReviews.push(c)
    } else if (c.fsrs.due < dayEnd) reviews.push(c)
  }

  const byNoteAge = (a: { note: NoteRef }, b: { note: NoteRef }) =>
    a.note.createdAt - b.note.createdAt || (a.note.id < b.note.id ? -1 : 1)
  learning.sort((a, b) => a.fsrs.due - b.fsrs.due)
  reviews.sort((a, b) => a.fsrs.due - b.fsrs.due)
  starredReviews.sort((a, b) => a.fsrs.due - b.fsrs.due)
  newCandidates.sort(byNoteAge)
  starredNew.sort(byNoteAge)
  plannedNew.sort(byNoteAge)

  const dueReviews = mixReviews(
    [...starredReviews, ...reviews.slice(0, reviewLimitRemaining(input.logsToday, settings))],
    settings.shuffleReviews ? dayKey(now, settings.dayStartsAt) : undefined,
  )

  const limits = newLimits(input)
  const newCards: Card[] = [...plannedNew, ...starredNew].map((x) => x.card)
  if (input.planNew) {
    // The plan decides the day's new words; "Học thêm" adds more on top (less those already met today).
    const byId = cardIndex(cards)
    const extraMet = new Set(
      input.logsToday
        .filter((l) => l.newNote)
        .map((l) => byId.get(l.cardId))
        .filter((c): c is Card => c !== undefined && !input.planNew!.has(c.noteId))
        .map((c) => c.id),
    ).size
    for (const { card } of newCandidates.slice(0, Math.max(0, input.extraNew - extraMet))) newCards.push(card)
  } else {
    for (const { card, note } of newCandidates) {
      if (limits.exhausted) break
      if (limits.admit(note.deckId)) newCards.push(card)
    }
  }

  let learningInQueue = learning.findIndex((c) => c.fsrs.due > now)
  if (learningInQueue < 0) learningInQueue = learning.length
  const queue = learning.slice(0, learningInQueue)
  let r = 0
  let n = 0
  while (r < dueReviews.length && n < newCards.length) {
    queue.push(...dueReviews.slice(r, r + REVIEWS_PER_NEW))
    r += REVIEWS_PER_NEW
    queue.push(newCards[n++])
  }
  queue.push(...dueReviews.slice(r), ...newCards.slice(n))

  if (queue.length === 0) {
    while (learningInQueue < learning.length && learning[learningInQueue].fsrs.due <= now + LEARN_AHEAD_MS) {
      queue.push(learning[learningInQueue++])
    }
  }

  return {
    queue,
    counts: { new: newCards.length, learning: learningInQueue, review: dueReviews.length },
    nextLearningDue: learning[learningInQueue]?.fsrs.due,
    newIds: new Set(newCards.map((c) => c.id)),
    unseenNew: newCandidates.length - (newCards.length - starredNew.length - plannedNew.length),
  }
}
