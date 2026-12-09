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
