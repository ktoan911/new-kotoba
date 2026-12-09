import { describe, expect, it } from 'vitest'
import { buildReminderIcs } from './ics'

const opts = {
  time: '20:30',
  startDate: new Date(2026, 11, 10),
  uid: 'kotoba-abc',
  summary: 'Học Kotoba mỗi ngày',
  dtstamp: new Date('2026-12-09T12:00:00Z'),
}
const lines = (s: string) => s.split('\r\n')

describe('buildReminderIcs', () => {
  it('builds a floating-time daily event with an alarm', () => {
    const ics = buildReminderIcs(opts)
    const l = lines(ics)
    for (const want of [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'BEGIN:VEVENT',
      'UID:kotoba-abc',
      'DTSTAMP:20261209T120000Z',
      'DTSTART:20261210T203000',
      'RRULE:FREQ=DAILY',
      'SUMMARY:Học Kotoba mỗi ngày',
      'BEGIN:VALARM',
      'TRIGGER:PT0M',
      'ACTION:DISPLAY',
      'END:VALARM',
      'END:VEVENT',
      'END:VCALENDAR',
    ]) {
      expect(l).toContain(want)
    }
    expect(ics.endsWith('\r\n')).toBe(true)
    expect(ics.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/)
  })

  it('escapes commas, semicolons, backslashes and newlines in text', () => {
    const l = lines(buildReminderIcs({ ...opts, summary: 'a,b;c\\d', description: 'x\ny' }))
    expect(l).toContain('SUMMARY:a\\,b\\;c\\\\d')
    expect(l).toContain('DESCRIPTION:x\\ny')
  })

  it('folds lines over 75 octets on code point boundaries', () => {
    const ics = buildReminderIcs({ ...opts, summary: 'Học '.repeat(60) })
    const l = lines(ics)
    const enc = new TextEncoder()
    for (const line of l) expect(enc.encode(line).length).toBeLessThanOrEqual(75)
    const unfolded = ics.replace(/\r\n /g, '')
    expect(unfolded).toContain('SUMMARY:' + 'Học '.repeat(60))
    expect(l.some((x) => x.startsWith(' '))).toBe(true)
    // no replacement characters from a split code point
    expect(ics).not.toContain('�')
  })

  it('rejects a bad time', () => {
    expect(() => buildReminderIcs({ ...opts, time: '25:00' })).toThrow()
    expect(() => buildReminderIcs({ ...opts, time: 'abc' })).toThrow()
  })
})
