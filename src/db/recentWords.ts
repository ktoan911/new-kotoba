import type { KotobaDB } from './db'
import type { Note, ReviewLog } from './types'
import { subtreeIds } from '../lib/decks'

/** "Đặt câu với từ vừa học" takes at most this many words. */
export const RECENT_WORDS_MAX = 3

/**
 * The newest words introduced today (SRS answers since `from` that were a word's first, `newNote`), newest
 * first, one per note, only still-active cards of notes in active decks within Học's deck selection (all
 * decks when `selectedDeckIds` is empty). An undone answer has no log, so its word is not here. Every read
 * starts before the first await, so this is safe in a live query.
 */
export async function loadRecentNewWords(
  d: KotobaDB,
  from: number,
  selectedDeckIds: string[],
  limit = RECENT_WORDS_MAX,
): Promise<Note[]> {
  const [logs, cards, notes, decks] = await Promise.all([
    d.reviewLogs.where('reviewedAt').aboveOrEqual(from).toArray() as Promise<ReviewLog[]>,
    d.cards.toArray(),
    d.notes.toArray(),
    d.decks.toArray(),
  ])
  const allIds = decks.map((x) => x.id)
  const inScope = subtreeIds(decks, selectedDeckIds.length > 0 ? selectedDeckIds : allIds)
  const cardById = new Map(cards.map((c) => [c.id, c]))
  const noteById = new Map(notes.map((n) => [n.id, n]))
  const out: Note[] = []
  const seen = new Set<string>()
  const fresh = logs.filter((l) => l.mode === 'srs' && l.newNote).sort((a, b) => b.reviewedAt - a.reviewedAt)
  for (const l of fresh) {
    if (out.length >= limit) break
    const card = cardById.get(l.cardId)
    const note = card && noteById.get(card.noteId)
    if (!card || card.suspended || !note || seen.has(note.id) || !inScope.has(note.deckId)) continue
    seen.add(note.id)
    out.push(note)
  }
  return out
}
