import type { ReviewLog } from '../db/types'
import { dayKey, dayStart } from './srs/day'

/**
 * Báo cáo tuần: what the learner did in one study week, Monday to Sunday (study days, so a week starts on
 * Monday at `dayStartsAt`). The report of a week is ready from Sunday 18:00 (`reportReadyAt`).
 */

export const READY_HOUR = 18
/** How long the bell announces a ready report that was not opened. */
export const ANNOUNCE_MS = 3 * 86_400_000
/** Meta key: the last week whose report was opened (the bell stops announcing it). */
export const WEEKLY_SEEN_KEY = 'weeklySeenWeek'
export const HARD_WORDS_MAX = 5
export const NEW_WORDS_SHOWN = 60

/** Start of the study week (Monday, `dayStartsAt`:00) containing `ts`. */
export function weekStart(ts: number, dayStartsAt: number): number {
  const d = new Date(dayStart(ts, dayStartsAt))
  const back = (d.getDay() + 6) % 7
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - back, dayStartsAt).getTime()
}

/** `weekStart` moved by `n` weeks (calendar weeks: a DST change keeps the local hour). */
export function shiftWeek(start: number, n: number, dayStartsAt: number): number {
  const d = new Date(start)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7 * n, dayStartsAt).getTime()
}

/** The week's key: its Monday, YYYY-MM-DD. */
export const weekKey = (start: number, dayStartsAt: number) => dayKey(start, dayStartsAt)

/** Sunday 18:00 of the week starting at `start`: from then its report is shown and announced. */
export function reportReadyAt(start: number): number {
  const d = new Date(start)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 6, READY_HOUR).getTime()
}

/** The week whose report is the latest ready one at `now`: this week from Sunday 18:00, else last week. */
export function latestReportWeek(now: number, dayStartsAt: number): number {
  const start = weekStart(now, dayStartsAt)
  return now >= reportReadyAt(start) ? start : shiftWeek(start, -1, dayStartsAt)
}

export interface WordRef {
  noteId: string
  front: string
  back: string
}

export interface WeekNumbers {
  /** study days with at least one answer */
  daysStudied: number
  /** answers (every grading) */
  reviews: number
  /** words met for the first time */
  newWords: number
  /** answers that were not "Quên" (Again), as a share of all answers; null with none */
  accuracy: number | null
  minutes: number
}

export interface WeeklyReport extends WeekNumbers {
  week: string
  start: number
  /** the next week's start */
  end: number
  /** answers per study day, Monday first (7 values) */
  perDay: number[]
  /** the words met for the first time, in order (at most NEW_WORDS_SHOWN) */
  newList: WordRef[]
  /** the words answered "Quên" most often, worst first */
  hard: (WordRef & { again: number })[]
  /** words the learner wrote in a sentence (Đặt câu) this week, and used in Nhập vai */
  sentenceWords: number
  kaiwaWords: number
  /** words used in either */
  usedWords: number
  /** Lộ trình days finished this week, over all decks */
  roadmapDays: number
  previous: WeekNumbers
}

export interface WeeklyInput {
  start: number
  dayStartsAt: number
  /** answers from the previous week's start to this week's end (more is ignored) */
  logs: readonly ReviewLog[]
  /** the note of each card */
  noteOfCard: ReadonlyMap<string, string>
  notes: ReadonlyMap<string, { front: string; back: string; usage?: { sentenceAt?: number; kaiwaAt?: number } }>
  /** finished Lộ trình days (their day keys), over all decks */
  roadmapDone: readonly string[]
}

function numbers(logs: readonly ReviewLog[], dayStartsAt: number): WeekNumbers {
  const days = new Set(logs.map((l) => dayKey(l.reviewedAt, dayStartsAt)))
  const again = logs.filter((l) => l.rating === 1).length
  return {
    daysStudied: days.size,
    reviews: logs.length,
    newWords: logs.filter((l) => l.newNote).length,
    accuracy: logs.length === 0 ? null : (logs.length - again) / logs.length,
    minutes: Math.round(logs.reduce((n, l) => n + Math.max(0, Math.min(l.durationMs, 5 * 60_000)), 0) / 60_000),
  }
}

export function weeklyReport(input: WeeklyInput): WeeklyReport {
  const { start, dayStartsAt } = input
  const end = shiftWeek(start, 1, dayStartsAt)
  const prevStart = shiftWeek(start, -1, dayStartsAt)
  const inWeek = input.logs.filter((l) => l.reviewedAt >= start && l.reviewedAt < end).sort((a, b) => a.reviewedAt - b.reviewedAt)
  const inPrev = input.logs.filter((l) => l.reviewedAt >= prevStart && l.reviewedAt < start)

  const ref = (noteId: string): WordRef | undefined => {
    const n = input.notes.get(noteId)
    return n ? { noteId, front: n.front, back: n.back } : undefined
  }

  const perDay = new Array<number>(7).fill(0)
  const dayIndex = new Map<string, number>()
  for (let i = 0; i < 7; i++) {
    const d = new Date(start)
    dayIndex.set(dayKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() + i, dayStartsAt).getTime(), dayStartsAt), i)
  }
  const againByNote = new Map<string, number>()
  const newList: WordRef[] = []
  const seenNew = new Set<string>()
  for (const l of inWeek) {
    const i = dayIndex.get(dayKey(l.reviewedAt, dayStartsAt))
    if (i !== undefined) perDay[i]++
    const noteId = input.noteOfCard.get(l.cardId)
    if (!noteId) continue
    if (l.rating === 1) againByNote.set(noteId, (againByNote.get(noteId) ?? 0) + 1)
    if (l.newNote && !seenNew.has(noteId)) {
      seenNew.add(noteId)
      const r = ref(noteId)
      if (r && newList.length < NEW_WORDS_SHOWN) newList.push(r)
    }
  }
  const hard = [...againByNote]
    .filter(([, n]) => n >= 2)
    .sort((a, b) => b[1] - a[1])
    .flatMap(([noteId, again]) => {
      const r = ref(noteId)
      return r ? [{ ...r, again }] : []
    })
    .slice(0, HARD_WORDS_MAX)

  let sentenceWords = 0
  let kaiwaWords = 0
  let usedWords = 0
  const within = (t: number | undefined) => t !== undefined && t >= start && t < end
  for (const n of input.notes.values()) {
    const s = within(n.usage?.sentenceAt)
    const k = within(n.usage?.kaiwaAt)
    if (s) sentenceWords++
    if (k) kaiwaWords++
    if (s || k) usedWords++
  }
  const weekDays = new Set(dayIndex.keys())

  return {
    week: weekKey(start, dayStartsAt),
    start,
    end,
    ...numbers(inWeek, dayStartsAt),
    perDay,
    newList,
    hard,
    sentenceWords,
    kaiwaWords,
    usedWords,
    roadmapDays: new Set(input.roadmapDone.filter((d) => weekDays.has(d))).size,
    previous: numbers(inPrev, dayStartsAt),
  }
}

/** The report in one line (the Sunday notification). */
export function reportLine(r: WeeklyReport): string {
  const parts = [`${r.daysStudied}/7 ngày học`, `${r.newWords} từ mới`, `${r.reviews} lượt ôn`]
  if (r.accuracy !== null) parts.push(`nhớ đúng ${Math.round(r.accuracy * 100)}%`)
  if (r.usedWords > 0) parts.push(`dùng ${r.usedWords} từ khi luyện`)
  return parts.join(' · ')
}
