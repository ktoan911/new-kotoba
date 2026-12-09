/** Short Vietnamese date and number formats for Kho từ (local time, fixed `dd/mm/yyyy` order). */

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
