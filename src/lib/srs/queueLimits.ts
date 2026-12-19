import type { Card, Deck, ReviewLog, Settings } from '../../db/types'
import { ancestorIds } from '../decks'

/** Daily limits for the study queue (TK §7.3), counted from today's SRS logs. */

export const srsLogs = (logs: ReviewLog[]) => logs.filter((l) => l.mode === 'srs')

/**
 * Reviews still allowed today: `maxReviewsPerDay` minus today's answers to cards that were in Review. The steps
 * of a new word (Learning) and of a forgotten one (Relearning) are not reviews and do not use the limit, as in
 * Anki: otherwise a day of new words leaves due reviews for later.
 */
export function reviewLimitRemaining(logsToday: ReviewLog[], settings: Settings): number {
  const done = srsLogs(logsToday).filter((l) => l.fsrsLog.state === 2).length
  return Math.max(0, settings.maxReviewsPerDay - done)
}

/** Remaining new-word slots: the global limit plus one per deck that sets `newPerDay` (covering its subtree). */
export class NewLimits {
  private global: number
  private readonly perDeck = new Map<string, number>()
  private readonly chains = new Map<string, string[]>()

  constructor(
    private readonly decks: Deck[],
    logsToday: ReviewLog[],
    settings: Settings,
    extraNew: number,
    cardById: Map<string, Card>,
  ) {
    // One entry per word introduced today (log → card → note; unknown card → the log itself).
    const introduced = new Map<string, string>()
    for (const log of srsLogs(logsToday)) {
      if (!log.newNote) continue
      const noteId = cardById.get(log.cardId)?.noteId
      const key = noteId !== undefined ? `note:${noteId}` : `log:${log.id}`
      if (!introduced.has(key)) introduced.set(key, log.deckId)
    }
    this.global = settings.newPerDay + extraNew - introduced.size
    for (const d of decks) {
      if (d.newPerDay !== undefined) this.perDeck.set(d.id, d.newPerDay + extraNew)
    }
    for (const deckId of introduced.values()) this.consume(deckId)
  }

  /** Decks on the path from `deckId` up to the root that set their own limit. */
  private capsFor(deckId: string): string[] {
    let chain = this.chains.get(deckId)
    if (!chain) {
      chain = [deckId, ...ancestorIds(this.decks, deckId)].filter((id) => this.perDeck.has(id))
      this.chains.set(deckId, chain)
    }
    return chain
  }

  private consume(deckId: string): void {
    for (const id of this.capsFor(deckId)) this.perDeck.set(id, this.perDeck.get(id)! - 1)
  }

  /** New words a note in `deckId` may still introduce (never below 0). */
  remaining(deckId: string): number {
    const caps = this.capsFor(deckId).map((id) => this.perDeck.get(id)!)
    return Math.max(0, Math.min(this.global, ...caps))
  }

  get exhausted(): boolean {
    return this.global <= 0
  }

  /** Takes one slot from the global limit and every limit over `deckId`, if all have room. */
  admit(deckId: string): boolean {
    if (this.remaining(deckId) <= 0) return false
    this.global--
    this.consume(deckId)
    return true
  }
}
