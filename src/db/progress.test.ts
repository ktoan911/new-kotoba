import { describe, expect, it, vi } from 'vitest'
import { liveQuery } from 'dexie'
import { createDb } from './db'
import { countReviewsSince, loadGoalDaysBefore } from './progress'
import type { ReviewLog } from './types'
import { dayStart } from '../lib/srs/day'
import { newId } from '../lib/ids'

const DAY = 86_400_000
const NOW = new Date('2026-12-10T10:00:00+07:00').getTime()
const FROM = dayStart(NOW, 4)

const log = (reviewedAt: number, mode: ReviewLog['mode'] = 'srs'): ReviewLog => ({
  id: newId(),
  cardId: 'c',
  rating: 3,
  reviewedAt,
  durationMs: 1,
  mode,
  fsrsLog: { rating: 3, state: 2, due: 0, stability: 1, difficulty: 1, scheduled_days: 1, learning_steps: 0, review: 0 },
  deckId: 'd',
})

describe('progress queries', () => {
  it('goal days before today and reviews since today', async () => {
    const d = createDb(`t-${newId()}`)
    await d.reviewLogs.bulkAdd([
      log(FROM - DAY + 1000),
      log(FROM - DAY + 2000),
      log(FROM - 2 * DAY + 1000),
      log(FROM + 1000),
      log(FROM + 2000, 'practice'),
    ])
    const days = await loadGoalDaysBefore(d, FROM, 2, 4)
    expect(days.size).toBe(1)
    expect(await countReviewsSince(d, FROM)).toBe(1)
    d.close()
  })

  // The streak history must not be re-read on every grade (spec §9: 10 000 words stay smooth).
  it('a live query of the history does not re-run when a log of today is added', async () => {
    const d = createDb(`t-${newId()}`)
    await d.reviewLogs.bulkAdd([log(FROM - DAY), log(FROM + 1000)])
    let historyRuns = 0
    let todayRuns = 0
    const history = liveQuery(() => {
      historyRuns++
      return loadGoalDaysBefore(d, FROM, 1, 4)
    }).subscribe(() => {})
    const today = liveQuery(() => {
      todayRuns++
      return countReviewsSince(d, FROM)
    }).subscribe(() => {})
    try {
      await vi.waitFor(() => expect([historyRuns, todayRuns]).toEqual([1, 1]))
      await d.reviewLogs.add(log(NOW))
      await vi.waitFor(() => expect(todayRuns).toBe(2))
      await new Promise((r) => setTimeout(r, 100))
      expect(historyRuns).toBe(1)

      // A change in the past (a restore, a deleted note) does re-run it.
      await d.reviewLogs.add(log(FROM - 3 * DAY))
      await vi.waitFor(() => expect(historyRuns).toBe(2))
    } finally {
      history.unsubscribe()
      today.unsubscribe()
      d.close()
    }
  })
})
