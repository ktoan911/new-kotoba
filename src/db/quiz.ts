import type { KotobaDB } from './db'
import { loadBrowseNotes } from './browse'
import { getSettings } from './settings'
import { grade } from './study'
import { afterAnswer, quizItem, type QuizCandidate, type QuizItem } from '../lib/quiz'
import { dayStart } from '../lib/srs/day'
import { weakWords } from '../lib/stats'

/** Which learnt words a quiz takes. */
export type QuizSource = 'mix' | 'recent' | 'weak'
export const RECENT_DAYS = 7

export interface QuizWords {
  /** the learnt words of each source, in the decks studied now */
  words: Record<QuizSource, QuizCandidate[]>
  /** where wrong options come from: the learnt words, or every word of those decks while there are few */
  pool: QuizItem[]
}

const POOL_MIN = 30

/** The learnt words (answered at least once in Học, not suspended) of the decks chosen in Học. */
export async function loadQuizWords(d: KotobaDB, now = Date.now()): Promise<QuizWords> {
  const { dayStartsAt } = await getSettings(d)
  const [notes, allNotes, cards, decks, logs] = await Promise.all([
    loadBrowseNotes(d, undefined, { now }),
    d.notes.toArray(),
    d.cards.toArray(),
    d.decks.toArray(),
    d.reviewLogs.toArray(),
  ])
  const cardOf = new Map(cards.map((c) => [c.noteId, c]))
  const weak = new Set(weakWords({ logs, cards, notes: allNotes, decks, now, dayStartsAt }, Infinity).map((w) => w.note.id))
  const from = dayStart(now, dayStartsAt) - (RECENT_DAYS - 1) * 86_400_000
  const recentCards = new Set(logs.filter((l) => l.newNote && l.reviewedAt >= from).map((l) => l.cardId))
  const mix: QuizCandidate[] = []
  const recent: QuizCandidate[] = []
  const all: QuizItem[] = []
  for (const n of notes) {
    const item = quizItem(n)
    if (!item) continue
    all.push(item)
    const card = cardOf.get(n.id)
    if (!card || card.suspended || card.fsrs.state === 0) continue
    const c = { item, weak: weak.has(n.id), mature: card.fsrs.state === 2 && card.fsrs.scheduled_days >= 21 }
    mix.push(c)
    if (recentCards.has(card.id)) recent.push(c)
  }
  return {
    words: { mix, recent, weak: mix.filter((c) => c.weak || c.item.note.quiz?.streak === 0) },
    pool: mix.length >= POOL_MIN ? mix.map((c) => c.item) : all,
  }
}

/** Keeps the first answer to a word in a quiz (the note's text and its schedule in Học stay as they are). */
export async function recordQuiz(d: KotobaDB, noteId: string, ok: boolean, now = Date.now()): Promise<void> {
  const { dayStartsAt } = await getSettings(d)
  await d.notes
    .where('id')
    .equals(noteId)
    .modify((n) => {
      n.quiz = afterAnswer(n.quiz, ok, now, dayStart(now, dayStartsAt))
    })
}

/** "Ôn lại trong Học": the missed words are graded Chưa thuộc, so Học brings them back today. */
export async function relearn(d: KotobaDB, noteIds: readonly string[]): Promise<void> {
  for (const id of noteIds) {
    const card = await d.cards.where('noteId').equals(id).first()
    if (card && !card.suspended) await grade(d, card.id, 1, { durationMs: 0 })
  }
}
