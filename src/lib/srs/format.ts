const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR

function dec(n: number): string {
  return (Math.round(n * 10) / 10).toString().replace('.', ',')
}

/** Short Vietnamese interval label (month = 30 days, year = 365 days). */
export function formatInterval(ms: number): string {
  if (ms < MIN) return '< 1 ph'
  if (ms < HOUR) return `${Math.round(ms / MIN)} ph`
  if (ms < DAY) return `${Math.round(ms / HOUR)} giờ`
  if (ms < 30 * DAY) return `${Math.round(ms / DAY)} ngày`
  if (ms < 365 * DAY) return `${dec(ms / (30 * DAY))} tháng`
  return `${dec(ms / (365 * DAY))} năm`
}
