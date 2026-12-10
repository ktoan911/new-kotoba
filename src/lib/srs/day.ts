/** Study-day boundaries in local time; a day starts at `dayStartsAt`:00. */

export function dayStart(ts: number, dayStartsAt: number): number {
  const d = new Date(ts)
  const start = new Date(d.getFullYear(), d.getMonth(), d.getDate(), dayStartsAt)
  if (start.getTime() > ts) start.setDate(start.getDate() - 1)
  return start.getTime()
}

export function nextDayStart(ts: number, dayStartsAt: number): number {
  const next = new Date(dayStart(ts, dayStartsAt))
  next.setDate(next.getDate() + 1)
  return next.getTime()
}

/** `YYYY-MM-DD` of the study day containing `ts`. */
export function dayKey(ts: number, dayStartsAt: number): string {
  const d = new Date(dayStart(ts, dayStartsAt))
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${mm}-${dd}`
}

/**
 * When the "HH:MM" reminder falls in the study day containing `now` (NaN when malformed). A study day
 * runs from `dayStartsAt`:00 to the same hour the next morning, so 20:00 is on the calendar day the study
 * day started (also when `now` is 01:00 the night after), and a time before `dayStartsAt` is that night.
 */
export function reminderAt(now: number, dayStartsAt: number, hhmm: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm)
  if (!m) return NaN
  const [h, mi] = [Number(m[1]), Number(m[2])]
  const start = new Date(dayStart(now, dayStartsAt))
  const at = new Date(start.getFullYear(), start.getMonth(), start.getDate(), h, mi)
  if (h < dayStartsAt) at.setDate(at.getDate() + 1)
  return at.getTime()
}
