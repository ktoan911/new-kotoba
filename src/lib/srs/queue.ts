import type { Card, CardKind, Deck, Note, ReviewLog, Settings } from '../../db/types'
import { subtreeIds } from '../decks'
import { nextDayStart } from './day'
import { NewLimits, reviewLimitRemaining } from './queueLimits'

/** Daily study queue (TK §7.3–7.4). Pure: all data comes in through `QueueInput`. */

export type CardDirection = 'ja-vi' | 'vi-ja' | 'mixed'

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
  direction: CardDirection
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
}

const LEARN_AHEAD_MS = 20 * 60_000
const REVIEWS_PER_NEW = 3

const DIRECTION_KINDS: Record<CardDirection, ReadonlySet<CardKind> | null> = {
  'ja-vi': new Set<CardKind>(['recognize', 'kanjiReadings']),
  'vi-ja': new Set<CardKind>(['recall']),
  mixed: null,
}

/** Which card of a new note is introduced first. */
const NEW_KIND_RANK: Partial<Record<CardKind, number>> = { recognize: 0, recall: 1, kanjiReadings: 2 }
const newKindRank = (k: CardKind) => NEW_KIND_RANK[k] ?? 3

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

export function buildQueue(input: QueueInput): QueueResult {
  const { cards, notes, decks, settings, now, direction } = input
  const allowedDecks = selectedDecks(decks, input.deckIds)
  const kinds = new Set<CardKind>([...settings.enabledKinds, 'kanjiReadings'])
  const directionKinds = DIRECTION_KINDS[direction]
  const dayEnd = nextDayStart(now, settings.dayStartsAt)

  const eligible = (c: Card) =>
    !c.suspended &&
    !(c.buriedUntil !== undefined && c.buriedUntil > now) &&
    kinds.has(c.kind) &&
    (directionKinds === null || directionKinds.has(c.kind))

  const cardsByNote = new Map<string, Card[]>()
  for (const c of cards) {
    const list = cardsByNote.get(c.noteId)
    if (list) list.push(c)
    else cardsByNote.set(c.noteId, [c])
  }

  const learning: Card[] = []
  const reviews: Card[] = []
  const newCandidates: { card: Card; note: NoteRef }[] = []
  for (const [noteId, noteCards] of cardsByNote) {
    const note = notes.get(noteId)
    if (!note || !allowedDecks.has(note.deckId)) continue
    if (noteCards.every((c) => c.fsrs.state === 0)) {
      let pick: Card | undefined
      for (const c of noteCards) {
        if (eligible(c) && (!pick || newKindRank(c.kind) < newKindRank(pick.kind))) pick = c
      }
      if (pick) newCandidates.push({ card: pick, note })
      continue
    }
    for (const c of noteCards) {
      if (!eligible(c)) continue
      if (isLearning(c)) learning.push(c)
      else if (c.fsrs.state === 0 || c.fsrs.due < dayEnd) reviews.push(c)
    }
  }

  learning.sort((a, b) => a.fsrs.due - b.fsrs.due)
  reviews.sort((a, b) => a.fsrs.due - b.fsrs.due)
  newCandidates.sort((a, b) => a.note.createdAt - b.note.createdAt || (a.note.id < b.note.id ? -1 : 1))

  const dueReviews = reviews.slice(0, reviewLimitRemaining(input.logsToday, settings))

  const limits = newLimits(input)
  const newCards: Card[] = []
  for (const { card, note } of newCandidates) {
    if (limits.exhausted) break
    if (limits.admit(note.deckId)) newCards.push(card)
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
  }
}
