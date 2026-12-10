/** Short Vietnamese date, number and duration formats (local time, fixed `dd/mm/yyyy` order). */

const pad = (n: number) => String(n).padStart(2, '0')

/** `10/12/2026` */
export function formatDate(ts: number): string {
  const t = new Date(ts)
  return `${pad(t.getDate())}/${pad(t.getMonth() + 1)}/${t.getFullYear()}`
}

/** `10/12/2026 14:05` */
export function formatDateTime(ts: number): string {
  const t = new Date(ts)
  return `${formatDate(ts)} ${pad(t.getHours())}:${pad(t.getMinutes())}`
}

/** One decimal with a decimal comma: 12.5 → "12,5", 3 → "3". */
export function formatDecimal(n: number): string {
  return String(Math.round(n * 10) / 10).replace('.', ',')
}

/** Study time: "0 phút", "dưới 1 phút", "12 phút", "1 giờ 5 phút" (whole minutes, rounded down). */
export function formatDuration(ms: number): string {
  if (ms <= 0) return '0 phút'
  const minutes = Math.floor(ms / 60_000)
  if (minutes === 0) return 'dưới 1 phút'
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (h === 0) return `${m} phút`
  return m === 0 ? `${h} giờ` : `${h} giờ ${m} phút`
}

/** 0.876 → "88%" */
export function formatPercent(ratio: number): string {
  return `${Math.round(ratio * 100)}%`
}

const STRIP_EDGE_PUNCT = /^[\s\p{P}]+|[\s\p{P}]+$/gu

/** Search form of Vietnamese text: no accents, đ → d, lower case, single spaces, no edge punctuation. */
export function normalizeVietnamese(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(STRIP_EDGE_PUNCT, '')
}
