/**
 * Lộ trình học: each deck, studied on its own, gets a plan for the day (pure; the data comes in).
 *
 * The plan follows what the research on vocabulary learning agrees on:
 * - a balance of deliberate study (the cards) and using the words (Nation's four strands: language-focused
 *   learning, meaning-focused output, fluency), not cards alone;
 * - spaced retrieval: reviews come first every day, and a word is used in a sentence only from the day after
 *   it was learnt, in a conversation two days later or more (spacing beats massing; expanding gaps help);
 * - productive use: writing a sentence with a word, then having to recall it in a conversation, makes it stick
 *   far better than meeting it again (Webb 2005; the involvement load hypothesis).
 *
 * The plan goes by progress, not by the calendar: a day not studied moves nothing, what a day left unfinished
 * comes back the next day (the same new words, the words not yet used), and after a long break with many
 * cards due the day is a catch-up day with no new words.
 */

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
/** After this many sessions of new words comes one practice day. */
export const LEARN_SESSIONS_PER_CYCLE = 2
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
  /** cards of the deck due today (Review and Learning) */
  dueReviews: number
  batch: number
  /** start of the last study day with an answer in this deck before today; undefined if none */
  lastStudyDayStart?: number
  /**
   * Đặt câu and Nhập vai can be used (the AI is set up). Without them the plan is cards only: no practice
   * steps and no practice days, so a day never waits on something that cannot be done. Default true.
   */
  practice?: boolean
}

/** Plans today for one deck. */
export function decidePlanDay(input: PlanInput): PlanDay {
  const { today, todayStart, words, dueReviews } = input
  // 0 is allowed: no new words (the deck's limit is 0).
  const batch = Math.min(BATCH_MAX, Math.max(0, Math.round(input.batch) || 0))
  const byId = new Map(words.map((w) => [w.id, w]))
  const finished = input.days.filter((d) => d.done).length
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
  const day = (kind: PlanKind, reason: string, newIds: string[] = [], lists = { sentenceIds, kaiwaIds: [] as string[] }): PlanDay => ({
    day: today,
    kind,
    newIds,
    sentenceIds: lists.sentenceIds,
    kaiwaIds: lists.kaiwaIds,
    done: false,
    reason,
  })

  // Back after days off with a pile of reviews: catch up first.
  const gap = input.lastStudyDayStart === undefined ? 0 : Math.round((todayStart - input.lastStudyDayStart) / DAY_MS) - 1
  if (gap >= 2 && dueReviews > 2 * batch) {
    return day('on_bu', `Bạn nghỉ ${gap} ngày, có ${dueReviews} thẻ đến hạn: hôm nay ôn bù, chưa thêm từ mới.`, [], {
      sentenceIds: sentenceIds.slice(0, 3),
      kaiwaIds: [],
    })
  }
  // The last plan day left new words unlearnt: those, and no more.
  const unfinished = last && last.kind === 'hoc' && !last.done ? last.newIds.filter((id) => byId.get(id)?.learnedAt === undefined) : []
  if (unfinished.length > 0) {
    return day('hoc', `Buổi trước còn ${unfinished.length} từ mới chưa học: học nốt, chưa thêm từ khác.`, unfinished)
  }
  if (newLeft.length === 0) {
    const reason = words.length === 0 ? 'Tập chưa có thẻ nào.' : practice ? 'Đã học hết thẻ của tập: từ giờ là ôn và luyện dùng từ.' : 'Đã học hết thẻ của tập: từ giờ là ôn thẻ đến hạn.'
    return day('luyen', reason, [], { sentenceIds, kaiwaIds })
  }
  if (practice && batch > 0 && unused.length >= 2 * batch) {
    return day('luyen', `Có ${unused.length} từ đã học mà chưa dùng lần nào: hôm nay luyện dùng, chưa thêm từ mới.`, [], { sentenceIds, kaiwaIds })
  }
  if (practice && finished % (LEARN_SESSIONS_PER_CYCLE + 1) === LEARN_SESSIONS_PER_CYCLE) {
    return day('luyen', `Cứ sau ${LEARN_SESSIONS_PER_CYCLE} buổi học từ mới là một buổi luyện dùng từ đã học.`, [], { sentenceIds, kaiwaIds })
  }
  return day('hoc', sentenceIds.length > 0 ? 'Học từ mới, rồi đặt câu với từ đã học hôm trước.' : 'Học từ mới.', newLeft.slice(0, batch).map((w) => w.id))
}

export type StepKey = 'review' | 'new' | 'sentence' | 'kaiwa'

export interface PlanStep {
  key: StepKey
  /** words (or cards due) the step is about */
  total: number
  /** how many of them are done */
  done: number
  finished: boolean
  /** the words still to do (empty for reviews) */
  left: string[]
}

/**
 * Where today's plan stands. `since` is when credit starts (today's start; for an older day, that day's
 * start, so a step finished late still counts).
 */
export function planSteps(plan: PlanDay, state: { dueReviews: number; words: ReadonlyMap<string, WordState>; since: number }): PlanStep[] {
  const steps: PlanStep[] = []
  steps.push({ key: 'review', total: state.dueReviews, done: 0, finished: state.dueReviews === 0, left: [] })
  const add = (key: StepKey, ids: string[], hit: (w: WordState) => boolean) => {
    if (ids.length === 0) return
    const left = ids.filter((id) => {
      const w = state.words.get(id)
      // A word deleted since counts as done: nothing is left to do with it.
      return w !== undefined && !hit(w)
    })
    const done = ids.length - left.length
    steps.push({ key, total: ids.length, done, finished: left.length === 0, left })
  }
  add('new', plan.newIds, (w) => w.learnedAt !== undefined)
  add('sentence', plan.sentenceIds, (w) => (w.sentenceAt ?? 0) >= state.since)
  add('kaiwa', plan.kaiwaIds, (w) => (w.kaiwaAt ?? 0) >= state.since)
  return steps
}

export const planFinished = (steps: PlanStep[]) => steps.every((s) => s.finished)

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

/** Sessions still needed to meet every new word: two learning days, then one practice day, per cycle. */
export function sessionsLeft(newLeft: number, batch: number): number {
  if (newLeft <= 0) return 0
  const learning = Math.ceil(newLeft / Math.max(BATCH_MIN, batch))
  return learning + Math.floor((learning - 1) / LEARN_SESSIONS_PER_CYCLE)
}
