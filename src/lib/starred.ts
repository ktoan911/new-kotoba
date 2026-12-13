import type { Deck } from '../db/types'
import { subtreeIds } from './decks'
import { dayStart } from './srs/day'

/** How many study days "Chỉ học từ gắn sao" can last, as offered in its dialog. */
export const STARRED_DAYS = [1, 2, 3, 5, 7, 14, 30] as const

/** Decks in "Chỉ học từ gắn sao" at `now`, each with its subdecks: there only starred notes are studied. */
export function starredOnlyDeckIds(decks: Deck[], now: number): Set<string> {
  const active = decks.filter((d) => d.starredOnlyUntil !== undefined && d.starredOnlyUntil > now).map((d) => d.id)
  return active.length === 0 ? new Set() : subtreeIds(decks, active, { includeArchived: true })
}

/** The end of "Chỉ học từ gắn sao" for `days` study days starting with today's: the start of the day after. */
export function starredOnlyEnd(now: number, days: number, dayStartsAt: number): number {
  const start = new Date(dayStart(now, dayStartsAt))
  start.setDate(start.getDate() + days)
  return start.getTime()
}

/**
 * In "Chỉ học từ gắn sao", every starred word comes up once a day whatever its schedule: a started card is
 * studied today unless it was already reviewed today (its last review is at or after today's start).
 */
export function starredReviewToday(lastReview: number | undefined, now: number, dayStartsAt: number): boolean {
  return lastReview === undefined || lastReview < dayStart(now, dayStartsAt)
}
