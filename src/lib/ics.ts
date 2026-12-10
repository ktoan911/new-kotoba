/** Daily reminder as an iCalendar file: floating local time, CRLF, 75-octet folded lines. */

export interface ReminderIcsOptions {
  /** 'HH:MM' local time */
  time: string
  startDate: Date
  uid: string
  summary: string
  description?: string
  dtstamp: Date
}

const MAX_OCTETS = 75
const encoder = new TextEncoder()

const escapeText = (s: string) =>
  s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r\n|\r|\n/g, '\\n')

const pad = (n: number, w = 2) => String(n).padStart(w, '0')

/** Folds at 75 octets (UTF-8); continuation lines begin with one space and never split a code point. */
function fold(line: string): string[] {
  const out: string[] = []
  let current = ''
  let size = 0
  for (const ch of line) {
    const n = encoder.encode(ch).length
    if (size + n > MAX_OCTETS) {
      out.push(current)
      current = ' '
      size = 1
    }
    current += ch
    size += n
  }
  out.push(current)
  return out
}

export function buildReminderIcs(opts: ReminderIcsOptions): string {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(opts.time)
  if (!m) throw new Error('Giờ nhắc không hợp lệ.')
  const s = opts.startDate
  const start = `${pad(s.getFullYear(), 4)}${pad(s.getMonth() + 1)}${pad(s.getDate())}T${m[1]}${m[2]}00`
  const t = opts.dtstamp
  const stamp = `${pad(t.getUTCFullYear(), 4)}${pad(t.getUTCMonth() + 1)}${pad(t.getUTCDate())}T${pad(t.getUTCHours())}${pad(t.getUTCMinutes())}${pad(t.getUTCSeconds())}Z`
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Kotoba//Reminder//VI',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${escapeText(opts.uid)}`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${start}`,
    'RRULE:FREQ=DAILY',
    `SUMMARY:${escapeText(opts.summary)}`,
  ]
  if (opts.description) lines.push(`DESCRIPTION:${escapeText(opts.description)}`)
  lines.push(
    'BEGIN:VALARM',
    'TRIGGER:PT0M',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeText(opts.summary)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  )
  return lines.flatMap(fold).join('\r\n') + '\r\n'
}

/**
 * First occurrence of a daily reminder at `time` ('HH:MM'): today if that time is still ahead, else
 * tomorrow. Built from local date parts (never `new Date('YYYY-MM-DD')`, which is UTC midnight).
 */
export function reminderStartDate(now: number, time: string): Date {
  const [h, m] = time.split(':').map(Number)
  const t = new Date(now)
  const today = new Date(t.getFullYear(), t.getMonth(), t.getDate(), h, m)
  return today.getTime() > now ? today : new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1, h, m)
}
