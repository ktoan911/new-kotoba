import type { KotobaDB } from './db'
import { getSettings } from './settings'
import type { Note, ReviewLog } from './types'
import { subtreeIds } from '../lib/decks'
import { dayStart } from '../lib/srs/day'
import { weakWords } from '../lib/stats'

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

/**
 * The words a Nhập vai session weaves in ("Dùng từ đang học"): today's new words first, then the words of
 * "Từ cần ôn", at most `limit`, one per note. Read once when the screen opens (not a live query).
 */
export async function loadPracticeWords(d: KotobaDB, now = Date.now(), limit = 5): Promise<Note[]> {
  const settings = await getSettings(d)
  const recent = await loadRecentNewWords(d, dayStart(now, settings.dayStartsAt), settings.selectedDeckIds, limit)
  if (recent.length >= limit) return recent
  const [logs, cards, notes, decks] = await Promise.all([
    d.reviewLogs.toArray() as Promise<ReviewLog[]>,
    d.cards.toArray(),
    d.notes.toArray(),
    d.decks.toArray(),
  ])
  const out = [...recent]
  const seen = new Set(recent.map((n) => n.id))
  for (const w of weakWords({ logs, cards, notes, decks, now, dayStartsAt: settings.dayStartsAt }, limit)) {
    if (out.length >= limit) break
    if (seen.has(w.note.id)) continue
    seen.add(w.note.id)
    out.push(w.note)
  }
  return out
}
