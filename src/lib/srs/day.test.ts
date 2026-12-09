import { describe, expect, it } from 'vitest'
import { dayKey, dayStart, nextDayStart } from './day'

const t = (s: string) => new Date(s).getTime()

describe('study day boundary (dayStartsAt = 4)', () => {
  it('dayKey belongs to the previous day before 04:00', () => {
    expect(dayKey(t('2026-12-10T03:59:00+07:00'), 4)).toBe('2026-12-09')
    expect(dayKey(t('2026-12-10T04:00:00+07:00'), 4)).toBe('2026-12-10')
  })
  it('nextDayStart is 04:00 the next calendar day', () => {
    expect(nextDayStart(t('2026-12-09T10:00:00+07:00'), 4)).toBe(t('2026-12-10T04:00:00+07:00'))
    expect(nextDayStart(t('2026-12-10T02:00:00+07:00'), 4)).toBe(t('2026-12-10T04:00:00+07:00'))
  })
  it('dayStart is the most recent 04:00', () => {
    expect(dayStart(t('2026-12-10T02:00:00+07:00'), 4)).toBe(t('2026-12-09T04:00:00+07:00'))
    expect(dayStart(t('2026-12-10T04:00:00+07:00'), 4)).toBe(t('2026-12-10T04:00:00+07:00'))
  })
})
