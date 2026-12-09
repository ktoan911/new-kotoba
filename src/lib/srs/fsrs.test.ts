import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS } from '../../db/settings'
import { nextDayStart } from './day'
import { createScheduler, fromFsrsCard, toFsrsCard } from './fsrs'

const now = new Date('2026-12-09T10:00:00+07:00').getTime()
const s = createScheduler(DEFAULT_SETTINGS)

describe('scheduler', () => {
  it('new card graded Again returns in about 1 minute', () => {
    const { card } = s.next(s.newCard(now), now, 1)
    expect(card.due - now).toBeGreaterThanOrEqual(55_000)
    expect(card.due - now).toBeLessThanOrEqual(65_000)
  })
  it('new card graded Easy does not return the same study day', () => {
    const { card, log } = s.next(s.newCard(now), now, 4)
    expect(card.due).toBeGreaterThanOrEqual(nextDayStart(now, 4))
    expect(log.rating).toBe(4)
    expect(log.review).toBe(now)
    expect(card.last_review).toBe(now)
  })
  it('preview has 4 ordered keys', () => {
    const p = s.preview(s.newCard(now), now)
    expect(Object.keys(p).sort()).toEqual(['1', '2', '3', '4'])
    expect(p[1]).toBeLessThan(p[3])
    expect(p[3]).toBeLessThan(p[4])
  })
  it('fromFsrsCard(toFsrsCard(x)) round-trips', () => {
    const fresh = s.newCard(now)
    expect(fromFsrsCard(toFsrsCard(fresh))).toEqual(fresh)
    const reviewed = s.next(fresh, now, 3).card
    expect(fromFsrsCard(toFsrsCard(reviewed))).toEqual(reviewed)
  })
})
