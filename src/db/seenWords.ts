import { deckTreeIds } from '../lib/decks'
import type { KotobaDB } from './db'

export interface SeenWord {
  front: string
  back: string
  /** when the word was first studied or practised */
  firstSeenAt: number
}

/**
 * The words of a deck (its tree, as Học and "Xuất (.tsv)" see it) that the learner has already met: a card
 * past New, or any grading of it in Học or Thẻ ghi nhớ. In the order they were first met, then by age.
 * `total` is every word of the tree, met or not.
 */
export async function seenWords(d: KotobaDB, deckId: string): Promise<{ words: SeenWord[]; total: number }> {
  return d.transaction('r', d.decks, d.notes, d.cards, d.reviewLogs, async () => {
    const tree = deckTreeIds(await d.decks.toArray(), deckId)
    const notes = await d.notes.where('deckId').anyOf([...tree]).toArray()
    if (notes.length === 0) return { words: [], total: 0 }
    const cards = await d.cards.where('noteId').anyOf(notes.map((n) => n.id)).toArray()
    const noteOf = new Map(cards.map((c) => [c.id, c.noteId]))

    const first = new Map<string, number>()
    const meet = (noteId: string, at: number) => {
      const t = first.get(noteId)
      if (t === undefined || at < t) first.set(noteId, at)
    }
    const logs = cards.length ? await d.reviewLogs.where('cardId').anyOf(cards.map((c) => c.id)).toArray() : []
    for (const l of logs) {
      const noteId = noteOf.get(l.cardId)
      if (noteId) meet(noteId, l.reviewedAt)
    }
    // Past New without a log (e.g. logs from before a restore): the last review, or else "some time".
    for (const c of cards) {
      if ((c.fsrs.state !== 0 || c.fsrs.reps > 0) && !first.has(c.noteId)) first.set(c.noteId, c.fsrs.last_review ?? Number.MAX_SAFE_INTEGER)
    }

    const words = notes
      .filter((n) => first.has(n.id))
      .sort((a, b) => first.get(a.id)! - first.get(b.id)! || a.createdAt - b.createdAt)
      .map((n) => ({ front: n.front, back: n.back, firstSeenAt: first.get(n.id)! }))
    return { words, total: notes.length }
  })
}

const oneLine = (s: string, sep: string) =>
  s
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter(Boolean)
    .join(sep)

const pad = (n: number) => String(n).padStart(2, '0')

/**
 * The "Xuất từ đã học (.txt)" file: the deck path, how many words were met out of all, the date, then one
 * numbered line per word: "1. 駅 — えき · nhà ga" (a face's lines joined, so each word stays on one line).
 */
export function seenWordsText(path: string, words: { front: string; back: string }[], total: number, now: Date): string {
  const date = `${pad(now.getDate())}/${pad(now.getMonth() + 1)}/${now.getFullYear()}`
  const lines = [
    path,
    `Từ đã học: ${words.length}/${total} · xuất ngày ${date}`,
    '',
    ...words.map((w, i) => {
      const back = oneLine(w.back, ' · ')
      return `${i + 1}. ${oneLine(w.front, ' / ')}${back ? ` — ${back}` : ''}`
    }),
  ]
  return `${lines.join('\n')}\n`
}
