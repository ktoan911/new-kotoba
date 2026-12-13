import type { KotobaDB } from './db'
import { getSettings } from './settings'
import { deckTreeIds } from '../lib/decks'
import { starredOnlyEnd } from '../lib/starred'

/** Stars (☆ on a card) and "Chỉ học từ gắn sao". A star is part of its note, so each deck has its own. */

/** Stars or unstars a note; its content, `updatedAt` and progress stay as they are. */
export async function setStarred(d: KotobaDB, noteId: string, on: boolean, now = Date.now()): Promise<void> {
  await d.notes.update(noteId, { starredAt: on ? now : undefined })
}

/** Removes every star of a deck and its subdecks. */
export async function clearStars(d: KotobaDB, deckId: string): Promise<void> {
  await d.transaction('rw', d.decks, d.notes, async () => {
    const ids = deckTreeIds(await d.decks.toArray(), deckId)
    await d.notes
      .where('starredAt')
      .above(0)
      .filter((n) => ids.has(n.deckId))
      .modify((n) => {
        delete n.starredAt
      })
  })
}

/** Turns "Chỉ học từ gắn sao" on for `days` study days (today counts as the first), or off with `null`. */
export async function setStarredOnly(d: KotobaDB, deckId: string, days: number | null, now = Date.now()): Promise<void> {
  const { dayStartsAt } = await getSettings(d)
  await d.transaction('rw', d.decks, async () => {
    const deck = await d.decks.get(deckId)
    if (!deck) throw new Error('Không tìm thấy tập.')
    if (days === null) delete deck.starredOnlyUntil
    else deck.starredOnlyUntil = starredOnlyEnd(now, days, dayStartsAt)
    await d.decks.put(deck)
  })
}
