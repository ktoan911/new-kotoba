/**
 * Thông báo đẩy (push reminders): what the app and `POST /api/push` send each other. The server keeps, per
 * subscription, the learner's reminder settings and a small plan of the coming days (counts only, never
 * words), and a scheduled call (`op: 'tick'`, every 15 minutes) sends the reminder and the weekly report.
 */

export const PUSH_API = '/api/push'
export const PUSH_BODY_MAX = 8 * 1024

/** Days of the plan the app sends (today first). */
export const PLAN_DAYS_MAX = 14
export const TEXT_MAX = 160

const DAY = /^\d{4}-\d{2}-\d{2}$/
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/

export interface PushPrefs {
  /** IANA time zone of the device, e.g. "Asia/Tokyo" */
  tz: string
  /** reminder time "HH:MM", local */
  remind: string
  /** hour the study day starts (settings.dayStartsAt) */
  dayStartsAt: number
  /** the daily reminder */
  daily: boolean
  /** the weekly report, Sunday from 18:00 */
  weekly: boolean
}

export interface PlanDayCounts {
  /** study day key, YYYY-MM-DD */
  day: string
  /** reviews due that day */
  reviews: number
  /** new words Học gives that day */
  newWords: number
}

export interface PushPlan {
  days: PlanDayCounts[]
  /** today's Lộ trình in a few words ("đặt câu với 3 từ, nhập vai"), for the reminder */
  roadmap?: { day: string; text: string }
  /** the study day whose cards the learner finished: no reminder that day */
  doneDay?: string
  /** this week's report in one line, for the Sunday notification */
  week?: { week: string; text: string }
}

/** The message a push carries to the service worker. */
export interface PushMessage {
  title: string
  body: string
  /** where a tap opens, inside the app ("#/…") */
  url: string
  /** a later message with the same tag replaces the earlier one */
  tag: string
}

export type PushRequest =
  | { op: 'key' }
  | { op: 'subscribe'; subscription: { endpoint: string; keys: { p256dh: string; auth: string } }; prefs: PushPrefs; plan?: PushPlan }
  | { op: 'update'; endpoint: string; prefs: PushPrefs; plan?: PushPlan }
  | { op: 'unsubscribe'; endpoint: string }
  | { op: 'test'; endpoint: string }
  | { op: 'tick' }

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const count = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 100_000 ? v : undefined)
const text = (v: unknown) => (typeof v === 'string' && v.length <= TEXT_MAX ? v : undefined)

/** A time zone the runtime knows. */
export function validTimeZone(tz: unknown): tz is string {
  if (typeof tz !== 'string' || tz.length === 0 || tz.length > 64) return false
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz })
    return true
  } catch {
    return false
  }
}

export function readPrefs(v: unknown): PushPrefs | undefined {
  if (!isObject(v)) return undefined
  const { tz, remind, dayStartsAt, daily, weekly } = v
  if (!validTimeZone(tz) || typeof remind !== 'string' || !TIME.test(remind)) return undefined
  if (typeof dayStartsAt !== 'number' || !Number.isInteger(dayStartsAt) || dayStartsAt < 0 || dayStartsAt > 23) return undefined
  if (typeof daily !== 'boolean' || typeof weekly !== 'boolean') return undefined
  return { tz, remind, dayStartsAt, daily, weekly }
}

/** The plan, or undefined when it is not one; extra fields are dropped. */
export function readPlan(v: unknown): PushPlan | undefined {
  if (!isObject(v) || !Array.isArray(v.days) || v.days.length > PLAN_DAYS_MAX) return undefined
  const days: PlanDayCounts[] = []
  for (const x of v.days) {
    if (!isObject(x) || typeof x.day !== 'string' || !DAY.test(x.day)) return undefined
    const reviews = count(x.reviews)
    const newWords = count(x.newWords)
    if (reviews === undefined || newWords === undefined) return undefined
    days.push({ day: x.day, reviews, newWords })
  }
  const plan: PushPlan = { days }
  if (v.roadmap !== undefined) {
    const r = v.roadmap
    if (!isObject(r) || typeof r.day !== 'string' || !DAY.test(r.day) || text(r.text) === undefined) return undefined
    plan.roadmap = { day: r.day, text: r.text as string }
  }
  if (v.doneDay !== undefined) {
    if (typeof v.doneDay !== 'string' || !DAY.test(v.doneDay)) return undefined
    plan.doneDay = v.doneDay
  }
  if (v.week !== undefined) {
    const w = v.week
    if (!isObject(w) || typeof w.week !== 'string' || !DAY.test(w.week) || text(w.text) === undefined) return undefined
    plan.week = { week: w.week, text: w.text as string }
  }
  return plan
}
