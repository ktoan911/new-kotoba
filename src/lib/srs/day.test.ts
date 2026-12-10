import { describe, expect, it } from 'vitest'
import { dayKey, dayStart, nextDayStart, reminderAt } from './day'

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

describe('reminderAt: the reminder time inside the current study day', () => {
  const local = (d: number, h: number, mi = 0) => new Date(2026, 11, d, h, mi).getTime()
  it('is that time on the calendar day the study day started', () => {
    expect(reminderAt(local(10, 21), 4, '20:00')).toBe(local(10, 20))
    expect(reminderAt(local(10, 5), 4, '20:00')).toBe(local(10, 20))
  })
  it('between midnight and the day start, the study day is still yesterday: its reminder has passed', () => {
    expect(reminderAt(local(11, 1, 30), 4, '20:00')).toBe(local(10, 20))
  })
  it('a reminder before the day start belongs to the night at the end of the study day', () => {
    expect(reminderAt(local(10, 22), 4, '02:00')).toBe(local(11, 2))
    expect(reminderAt(local(11, 3), 4, '02:00')).toBe(local(11, 2))
  })
  it('is NaN for a malformed time', () => {
    expect(reminderAt(local(10, 22), 4, 'x')).toBeNaN()
  })
})
