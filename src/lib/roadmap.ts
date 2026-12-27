/**
 * Lộ trình học: each deck, studied on its own, gets a plan for the day (pure; the data comes in).
 *
 * New words come first: every day studied brings a full batch of them, for as long as the deck has any.
 * - Spaced retrieval: the cards due are the first step every day.
 * - Using the words (Đặt câu, Nhập vai) helps them stick (Webb 2005), so the plan offers it each day, but it is
 *   optional: it never takes the place of new words and never holds a day up. A word is offered for a sentence
 *   from the day after it was learnt, and for a conversation two days later or more.
 *
 * The plan goes by progress, not by the calendar: a day not studied moves nothing, and the new words a day left
 * unlearnt come first the next day, topped up to a full batch.
 */

/** `luyen`: no new word left, or none wanted. `on_bu` (catch-up) is only found in days planned by older versions. */
export type PlanKind = 'hoc' | 'luyen' | 'on_bu'

export interface PlanDay {
  /** the study day (`dayKey`) */
  day: string
  kind: PlanKind
  /** words to learn today (New when the day was planned) */
  newIds: string[]
  /** words to write a sentence with (Đặt câu) */
  sentenceIds: string[]
  /** words to recall in a conversation (Nhập vai) */
  kaiwaIds: string[]
  /** every step was finished */
  done: boolean
  /** why the day is this kind, in Vietnamese, for the screen */
  reason: string
  /** the rules the day was planned with (`PLAN_RULES`); absent on days planned by older versions */
  rules?: number
}

export interface Roadmap {
  /** the learner turned the plan off for this deck */
  off?: boolean
  /** new words per learning day */
  batch?: number
  /** planned days, oldest first (kept short) */
  days: PlanDay[]
}

/** A word of the deck as the plan sees it. */
export interface WordState {
  id: string
  /** first answer in Học; undefined while the word is still New */
  learnedAt?: number
  /** uses in Đặt câu / Nhập vai, and when the last of each was */
  sentence: number
  kaiwa: number
  sentenceAt?: number
  kaiwaAt?: number
  /** the card's interval is 21 days or more ("Nhớ lâu") */
  mature: boolean
}

export const DAY_MS = 86_400_000
/** Words given to Đặt câu or Nhập vai in one day (Nhập vai takes 5 at most). */
export const PRACTICE_PER_DAY = 5
/** Today's plan is made again when it was planned with older rules (2: new words every day). */
export const PLAN_RULES = 2
/** A word goes into a conversation once it was learnt at least this many days ago. */
export const KAIWA_AFTER_DAYS = 2
/** Days kept in `Roadmap.days`. */
export const PLAN_HISTORY = 60
export const BATCH_MIN = 1
export const BATCH_MAX = 50

const byLearnt = (a: WordState, b: WordState) => (a.learnedAt ?? 0) - (b.learnedAt ?? 0)

export interface PlanInput {
  /** today's study day and when it started */
  today: string
  todayStart: number
  /** the deck's planned days before today */
  days: readonly PlanDay[]
  /** the deck's words (its subdecks included), oldest first */
  words: readonly WordState[]
  batch: number
  /**
   * Đặt câu and Nhập vai can be used (the AI is set up). Without them the plan is cards only. Default true.
   */
  practice?: boolean
}

/** Plans today for one deck. */
export function decidePlanDay(input: PlanInput): PlanDay {
  const { today, todayStart, words } = input
  // 0 is allowed: no new words (the deck's limit is 0).
  const batch = Math.min(BATCH_MAX, Math.max(0, Math.round(input.batch) || 0))
  const last = input.days.at(-1)
  const newLeft = words.filter((w) => w.learnedAt === undefined)
  const learnt = words.filter((w) => w.learnedAt !== undefined && w.learnedAt < todayStart).sort(byLearnt)
  // Learnt but never used: Đặt câu first, the oldest first.
  const unused = learnt.filter((w) => w.sentence + w.kaiwa === 0)
  // Used in a sentence, not yet in a conversation, and learnt long enough ago; else the least spoken words.
  const ready = learnt.filter((w) => w.sentence > 0 && w.kaiwa === 0 && (w.learnedAt ?? 0) <= todayStart - KAIWA_AFTER_DAYS * DAY_MS)
  const leastSpoken = [...learnt].sort((a, b) => a.kaiwa - b.kaiwa || (a.kaiwaAt ?? 0) - (b.kaiwaAt ?? 0))
  const practice = input.practice !== false
  const sentenceIds = practice ? unused.slice(0, PRACTICE_PER_DAY).map((w) => w.id) : []
  const kaiwaIds = practice ? (ready.length > 0 ? ready : learnt.length >= 3 ? leastSpoken : []).slice(0, PRACTICE_PER_DAY).map((w) => w.id) : []

  // What the last plan left unlearnt comes first, then the deck's next words, up to a full batch.
  const planned = new Set(last?.newIds)
  const leftover = newLeft.filter((w) => planned.has(w.id))
  const newIds = [...leftover, ...newLeft.filter((w) => !planned.has(w.id))].slice(0, batch).map((w) => w.id)

  let reason: string
  if (words.length === 0) reason = 'Tập chưa có thẻ nào.'
  else if (newLeft.length === 0) reason = 'Đã học hết từ mới của tập: từ giờ là ôn thẻ đến hạn.'
  else if (batch === 0) reason = 'Số từ mới mỗi ngày đang là 0: hôm nay chỉ ôn.'
  else if (leftover.length > 0) reason = 'Từ mới buổi trước chưa học được xếp lên đầu.'
  else reason = 'Học từ mới.'
  return { day: today, kind: newIds.length > 0 ? 'hoc' : 'luyen', newIds, sentenceIds, kaiwaIds, done: false, reason, rules: PLAN_RULES }
}

export type StepKey = 'review' | 'new' | 'sentence' | 'kaiwa'

export interface PlanStep {
  key: StepKey
  /** words (or cards due) the step is about */
  total: number
  /** how many of them are done */
  done: number
  finished: boolean
  /** using the words: offered, never needed to finish the day */
  optional: boolean
  /** the words still to do (empty for reviews) */
  left: string[]
}

/**
 * Where today's plan stands. `since` is when credit starts (today's start; for an older day, that day's
 * start, so a step finished late still counts).
 */
export function planSteps(plan: PlanDay, state: { dueReviews: number; words: ReadonlyMap<string, WordState>; since: number }): PlanStep[] {
  const steps: PlanStep[] = []
  steps.push({ key: 'review', total: state.dueReviews, done: 0, finished: state.dueReviews === 0, optional: false, left: [] })
  const add = (key: StepKey, ids: string[], hit: (w: WordState) => boolean) => {
    if (ids.length === 0) return
    const left = ids.filter((id) => {
      const w = state.words.get(id)
      // A word deleted since counts as done: nothing is left to do with it.
      return w !== undefined && !hit(w)
    })
    const done = ids.length - left.length
    steps.push({ key, total: ids.length, done, finished: left.length === 0, optional: key === 'sentence' || key === 'kaiwa', left })
  }
  add('new', plan.newIds, (w) => w.learnedAt !== undefined)
  add('sentence', plan.sentenceIds, (w) => (w.sentenceAt ?? 0) >= state.since)
  add('kaiwa', plan.kaiwaIds, (w) => (w.kaiwaAt ?? 0) >= state.since)
  return steps
}

/** The day is done: its cards are; the optional steps do not count. */
export const planFinished = (steps: readonly PlanStep[]) => steps.every((s) => s.finished || s.optional)

export type Rung = 'chua_hoc' | 'da_hoc' | 'da_dat_cau' | 'da_noi' | 'nho_lau'

export const RUNG_TEXT: Record<Rung, string> = {
  chua_hoc: 'Chưa học',
  da_hoc: 'Đã học thẻ',
  da_dat_cau: 'Đã đặt câu',
  da_noi: 'Đã dùng khi nói',
  nho_lau: 'Nhớ lâu',
}

/** How far along a word is: learnt, used in writing, used in speech, remembered for 3 weeks or more. */
export function rung(w: WordState): Rung {
  if (w.learnedAt === undefined) return 'chua_hoc'
  if (w.mature) return 'nho_lau'
  if (w.kaiwa > 0) return 'da_noi'
  if (w.sentence > 0) return 'da_dat_cau'
  return 'da_hoc'
}

/** Learning days still needed to meet every new word. */
export function sessionsLeft(newLeft: number, batch: number): number {
  return newLeft <= 0 ? 0 : Math.ceil(newLeft / Math.max(BATCH_MIN, batch))
}
