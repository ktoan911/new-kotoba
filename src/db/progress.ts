import type { KotobaDB } from './db'
import { goalDays } from '../lib/stats'

/**
 * Study days before `from` (today's day start) on which the daily goal was met. Reads only the logs
 * before `from`, so in a live query a grading today, which adds a log after `from`, does not re-run
 * it: the whole history is read once per study day, not on every grade.
 */
export function loadGoalDaysBefore(
  d: KotobaDB,
  from: number,
  minDailyGoal: number,
  dayStartsAt: number,
): Promise<Set<number>> {
  return d.reviewLogs
    .where('reviewedAt')
    .below(from)
    .toArray()
    .then((logs) => goalDays(logs, minDailyGoal, dayStartsAt))
}

/** SRS reviews since `from` (today's day start). */
export function countReviewsSince(d: KotobaDB, from: number): Promise<number> {
  return d.reviewLogs
    .where('reviewedAt')
    .aboveOrEqual(from)
    .filter((l) => l.mode === 'srs')
    .count()
}
