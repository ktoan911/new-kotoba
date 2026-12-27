import type { PushPlan } from '../account/pushProtocol'
import { dayKey, nextDayStart } from '../lib/srs/day'
import { forecast } from '../lib/stats'
import { reportLine, weekKey, weekStart } from '../lib/weekly'
import type { KotobaDB } from './db'
import { getSettings } from './settings'
import { loadQueue } from './study'
import { loadWeeklyReport } from './weekly'

/** Study days the plan covers (today first), for days the app is not opened. */
export const PLAN_DAYS = 7

/**
 * What the server needs to remind this learner (counts only, never words): today's cards as Học counts
 * them and the reviews due on the next days, whether today's cards are done,
 * and this week's report line.
 */
export async function buildPushPlan(d: KotobaDB, now: number): Promise<PushPlan> {
  const s = await getSettings(d)
  const q = await loadQueue(d, { deckIds: s.selectedDeckIds, now, settings: s })
  const today = dayKey(now, s.dayStartsAt)
  const reviewCards = await d.cards.where('fsrs.state').equals(2).toArray()
  const ahead = forecast(reviewCards, now, PLAN_DAYS, s.dayStartsAt)
  const days = [{ day: today, reviews: q.counts.review + q.counts.learning, newWords: q.counts.new }]
  let t = now
  for (let i = 1; i < PLAN_DAYS; i++) {
    t = nextDayStart(t, s.dayStartsAt)
    days.push({ day: dayKey(t, s.dayStartsAt), reviews: ahead[i], newWords: Math.min(s.newPerDay, q.unseenNew + q.counts.new) })
  }
  const plan: PushPlan = { days }

  // The practice steps of the Lộ trình are optional, so the reminder leaves them out.
  if (q.queue.length === 0) plan.doneDay = today

  const start = weekStart(now, s.dayStartsAt)
  const report = await loadWeeklyReport(d, start, s.dayStartsAt)
  if (report.reviews > 0) plan.week = { week: weekKey(start, s.dayStartsAt), text: reportLine(report) }
  return plan
}
