import { dayKey, dayStart, nextDayStart } from './srs/day'
import { subtreeIds } from './decks'
import type { Card, Deck, Note, ReviewLog } from '../db/types'

/** Pure statistics. All time comes from `now`/`dayStartsAt`; every function is linear in its input. */

export type NoteStatus = 'new' | 'learning' | 'young' | 'mature' | 'suspended'

/** Vietnamese names of the statuses, in the order of `NoteStatus` (Kho từ, Thống kê). */
export const STATUS_LABELS: Record<NoteStatus, string> = {
  new: 'Mới',
  learning: 'Đang học',
  young: 'Đang nhớ',
  // Not "Đã thuộc": that is the grade button (Good), which a word gets long before it is remembered this long.
  mature: 'Nhớ lâu',
  suspended: 'Tạm ẩn',
}

/** `fsrs.lapses` from which a card is a leech, "Hay quên" (TK §7.6). */
export const LEECH_LAPSES = 6

const DAY_MS = 86_400_000
const MATURE_DAYS = 21

/** Whole-day number of a `YYYY-MM-DD` key (DST-proof, since it is calendar arithmetic in UTC). */
function keyDay(key: string): number {
  const [y, m, d] = key.split('-').map(Number)
  return Date.UTC(y, m - 1, d) / DAY_MS
}

/** Study-day number of a timestamp; consecutive study days differ by exactly 1. */
const studyDay = (ts: number, dayStartsAt: number) => keyDay(dayKey(ts, dayStartsAt))

/** Study days (`studyDay` numbers) with at least `minDailyGoal` SRS reviews. */
export function goalDays(logs: ReviewLog[], minDailyGoal: number, dayStartsAt: number): Set<number> {
  const perDay = new Map<number, number>()
  for (const l of logs) {
    if (l.mode !== 'srs') continue
    const day = studyDay(l.reviewedAt, dayStartsAt)
    perDay.set(day, (perDay.get(day) ?? 0) + 1)
  }
  const met = new Set<number>()
  for (const [day, n] of perDay) if (n >= minDailyGoal) met.add(day)
  return met
}

/**
 * Days in a row with the goal met, up to today. An unfinished today does not break the streak: it then
 * counts back from yesterday. `met` may hold only the days before today, with `todayMet` given apart.
 */
export function currentStreak(met: ReadonlySet<number>, todayMet: boolean, now: number, dayStartsAt: number): number {
  const today = studyDay(now, dayStartsAt)
  let day = today - 1
  let current = todayMet || met.has(today) ? 1 : 0
  while (met.has(day)) {
    current++
    day--
  }
  return current
}

export function computeStreak(
  logs: ReviewLog[],
  minDailyGoal: number,
  now: number,
  dayStartsAt: number,
): { current: number; longest: number } {
  const met = goalDays(logs, minDailyGoal, dayStartsAt)
  let longest = 0
  for (const day of met) {
    if (met.has(day - 1)) continue // not the start of a run
    let len = 1
    while (met.has(day + len)) len++
    longest = Math.max(longest, len)
  }
  return { current: currentStreak(met, false, now, dayStartsAt), longest }
}

/** Share of review-state answers that were not "Again" within the last `days` days; null without data. */
export function retention(logs: ReviewLog[], now: number, days = 30): number | null {
  const from = now - days * DAY_MS
  let total = 0
  let good = 0
  for (const l of logs) {
    if (l.mode !== 'srs' || l.fsrsLog.state !== 2 || l.reviewedAt < from || l.reviewedAt > now) continue
    total++
    if (l.rating > 1) good++
  }
  return total === 0 ? null : good / total
}

/** Review cards due per study day, day 0 includes overdue ones. */
export function forecast(cards: Card[], now: number, days: number, dayStartsAt: number): number[] {
  const out = new Array<number>(days).fill(0)
  const today = studyDay(now, dayStartsAt)
  for (const c of cards) {
    if (c.suspended || c.fsrs.state !== 2) continue
    const offset = Math.max(0, studyDay(c.fsrs.due, dayStartsAt) - today)
    if (offset < days) out[offset]++
  }
  return out
}

export function overloadWarning(next7: number[]): boolean {
  if (next7.length === 0) return false
  const max = Math.max(...next7)
  const avg = next7.reduce((a, b) => a + b, 0) / next7.length
  return max >= 20 && max > 1.5 * avg
}

/** Reviews per study day for the last 365 days (every day present, oldest first). */
export function heatmap(logs: ReviewLog[], now: number, dayStartsAt: number): Map<string, number> {
  const out = new Map<string, number>()
  const first = new Date(dayStart(now, dayStartsAt))
  for (let i = 364; i >= 0; i--) {
    const t = new Date(first)
    t.setDate(t.getDate() - i)
    out.set(dayKey(t.getTime(), dayStartsAt), 0)
  }
  for (const l of logs) {
    const key = dayKey(l.reviewedAt, dayStartsAt)
    const n = out.get(key)
    if (n !== undefined) out.set(key, n + 1)
  }
  return out
}

const RANK: Record<NoteStatus, number> = { new: 0, learning: 1, young: 2, mature: 3, suspended: 4 }

function cardStatus(c: Card): NoteStatus {
  if (c.fsrs.state === 0) return 'new'
  if (c.fsrs.state !== 2) return 'learning'
  return c.fsrs.scheduled_days >= MATURE_DAYS ? 'mature' : 'young'
}

/** The weakest active card decides; a note whose cards are all suspended is 'suspended'. */
export function noteStatus(cards: Card[]): NoteStatus {
  if (cards.length === 0) return 'new'
  let weakest: NoteStatus | undefined
  for (const c of cards) {
    if (c.suspended) continue
    const s = cardStatus(c)
    if (weakest === undefined || RANK[s] < RANK[weakest]) weakest = s
  }
  return weakest ?? 'suspended'
}

export function statusDistribution(
  notes: Note[],
  cardsByNote: Map<string, Card[]>,
): Record<NoteStatus, number> {
  const out: Record<NoteStatus, number> = { new: 0, learning: 0, young: 0, mature: 0, suspended: 0 }
  for (const n of notes) out[noteStatus(cardsByNote.get(n.id) ?? [])]++
  return out
}

/** `newNote` logs per rolling 7x24h bucket ending at `now`; index 0 is the oldest week. */
export function newPerWeek(logs: ReviewLog[], now: number, weeks = 12): number[] {
  const out = new Array<number>(weeks).fill(0)
  for (const l of logs) {
    if (!l.newNote) continue
    const bucket = Math.floor(Math.max(0, now - l.reviewedAt) / (7 * DAY_MS))
    if (bucket < weeks) out[weeks - 1 - bucket]++
  }
  return out
}

export function topLapses(
  notes: Note[],
  cardsByNote: Map<string, Card[]>,
  n = 20,
): { note: Note; lapses: number }[] {
  const rows: { note: Note; lapses: number }[] = []
  for (const note of notes) {
    let lapses = 0
    for (const c of cardsByNote.get(note.id) ?? []) lapses += c.fsrs.lapses
    if (lapses > 0) rows.push({ note, lapses })
  }
  return rows.sort((a, b) => b.lapses - a.lapses).slice(0, n)
}

/** Total `durationMs` of all logs (any mode) in the current study day. */
export function studyTimeToday(logs: ReviewLog[], now: number, dayStartsAt: number): number {
  const from = dayStart(now, dayStartsAt)
  const to = nextDayStart(now, dayStartsAt)
  let sum = 0
  for (const l of logs) if (l.reviewedAt >= from && l.reviewedAt < to) sum += l.durationMs
  return sum
}

/** SRS answers in the current study day, up to `now` (the daily goal counts these). */
export function reviewsToday(logs: ReviewLog[], now: number, dayStartsAt: number): number {
  const from = dayStart(now, dayStartsAt)
  let n = 0
  for (const l of logs) if (l.mode === 'srs' && l.reviewedAt >= from && l.reviewedAt <= now) n++
  return n
}

/** Study days, today included, that "Từ cần ôn" looks back over. */
export const WEAK_WORDS_DAYS = 30

export interface WeakWord {
  note: Note
  cardId: string
  /** "Chưa thuộc" (Again) answers in the window */
  again: number
  /** all SRS answers in the window */
  total: number
  /** distinct study days with at least one Again */
  againDays: number
}

/**
 * "Từ cần ôn" (spec 2026-12-14 §5.1): words answered Chưa thuộc in the last `WEAK_WORDS_DAYS` study days,
 * forgotten on more days first, then more Again answers, more lapses, lower stability, card id. Only active
 * cards (not suspended, not back to New) of notes in decks that are not archived; one row per note.
 */
export function weakWords(
  input: { logs: ReviewLog[]; cards: Card[]; notes: Note[]; decks: Deck[]; now: number; dayStartsAt: number },
  limit = 20,
): WeakWord[] {
  const { logs, now, dayStartsAt } = input
  const start = new Date(dayStart(now, dayStartsAt))
  start.setDate(start.getDate() - (WEAK_WORDS_DAYS - 1))
  const from = start.getTime()

  const perCard = new Map<string, { again: number; total: number; days: Set<number> }>()
  for (const l of logs) {
    if (l.mode !== 'srs' || l.reviewedAt < from || l.reviewedAt > now) continue
    let row = perCard.get(l.cardId)
    if (!row) perCard.set(l.cardId, (row = { again: 0, total: 0, days: new Set() }))
    row.total++
    if (l.rating === 1) {
      row.again++
      row.days.add(studyDay(l.reviewedAt, dayStartsAt))
    }
  }

  const activeDecks = subtreeIds(input.decks, input.decks.map((d) => d.id))
  const notes = new Map(input.notes.map((n) => [n.id, n]))
  const ranked: { word: WeakWord; card: Card }[] = []
  for (const card of input.cards) {
    const row = perCard.get(card.id)
    if (!row || row.again === 0 || card.suspended || card.fsrs.state === 0) continue
    const note = notes.get(card.noteId)
    if (!note || !activeDecks.has(note.deckId)) continue
    ranked.push({ word: { note, cardId: card.id, again: row.again, total: row.total, againDays: row.days.size }, card })
  }
  ranked.sort(
    (a, b) =>
      b.word.againDays - a.word.againDays ||
      b.word.again - a.word.again ||
      b.card.fsrs.lapses - a.card.fsrs.lapses ||
      a.card.fsrs.stability - b.card.fsrs.stability ||
      (a.card.id < b.card.id ? -1 : a.card.id > b.card.id ? 1 : 0),
  )

  const out: WeakWord[] = []
  const seen = new Set<string>()
  for (const { word } of ranked) {
    if (out.length >= limit) break
    if (seen.has(word.note.id)) continue
    seen.add(word.note.id)
    out.push(word)
  }
  return out
}
