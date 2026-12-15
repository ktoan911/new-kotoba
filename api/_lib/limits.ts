import type { Stmt } from '../../src/sync/turso.js'
import { HttpError } from './http.js'

/** Rate limits shared by the functions: who is asking (by address), and counters kept in Turso. */

export const DAY_MS = 24 * 60 * 60 * 1000

/** The client's address as Vercel passes it: the first `x-forwarded-for` entry. */
export function clientIp(request: Request): string {
  const first = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
  return first ? first.slice(0, 100) : 'unknown'
}

const IPV4 = /^\d{1,3}(?:\.\d{1,3}){3}$/

/** The 8 groups of an IPv6 address as numbers, or undefined when it is not one. */
function ipv6Groups(ip: string): number[] | undefined {
  let s = ip.toLowerCase().replace(/^\[|\]$/g, '').replace(/%.*$/, '')
  const v4 = /^(.*:)(\d{1,3}(?:\.\d{1,3}){3})$/.exec(s)
  if (v4) {
    const b = v4[2].split('.').map(Number)
    if (b.some((x) => x > 255)) return undefined
    s = `${v4[1]}${((b[0] << 8) | b[1]).toString(16)}:${((b[2] << 8) | b[3]).toString(16)}`
  }
  const halves = s.split('::')
  if (halves.length > 2) return undefined
  const part = (h: string) => (h === '' ? [] : h.split(':'))
  const head = part(halves[0])
  const tail = halves.length === 2 ? part(halves[1]) : []
  const fill = 8 - head.length - tail.length
  if (halves.length === 2 ? fill < 1 : fill !== 0) return undefined
  const groups = [...head, ...Array<string>(fill).fill('0'), ...tail]
  if (!groups.every((g) => /^[0-9a-f]{1,4}$/.test(g))) return undefined
  return groups.map((g) => parseInt(g, 16))
}

/**
 * The key an address is counted under: an IPv4 address as it is; an IPv6 address by its /64 network
 * ("2001:db8:1:2::/64"), since one home or phone gets a whole /64 and can change the rest at will. An
 * IPv4-mapped IPv6 address counts as its IPv4 address. Anything else is counted as it came.
 */
export function ipBucket(ip: string): string {
  if (IPV4.test(ip)) return ip
  const g = ip.includes(':') ? ipv6Groups(ip) : undefined
  if (!g) return ip.toLowerCase()
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) {
    return [g[6] >> 8, g[6] & 255, g[7] >> 8, g[7] & 255].join('.')
  }
  return `${g
    .slice(0, 4)
    .map((x) => x.toString(16))
    .join(':')}::/64`
}

/** The bucket of the request's address. */
export const requestBucket = (request: Request) => ipBucket(clientIp(request))

/** The UTC day of a time, "2026-12-15". */
export const utcDay = (now: number) => new Date(now).toISOString().slice(0, 10)

/** Time until the next UTC midnight, as the client's 429 reader expects: "5h12m", "7m" (rounded up to the minute). */
export function untilUtcMidnight(now: number): string {
  const minutes = Math.max(1, Math.ceil((DAY_MS - (now % DAY_MS)) / 60_000))
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return h > 0 ? `${h}h${m}m` : `${m}m`
}

/** The UTC minute of a time (the window of the per-minute limits). */
export const minuteOf = (now: number) => Math.floor(now / 60_000)

/** 429 for a per-minute limit, with the seconds left in this minute, as the client's 429 reader expects. */
export function perMinuteLimited(now: number): HttpError {
  const wait = Math.max(1, Math.ceil(((minuteOf(now) + 1) * 60_000 - now) / 1000))
  return new HttpError(429, 'rate_limited', `Rate limit reached on requests per minute. Please try again in ${wait}s.`)
}

/**
 * One more on the counter `(key, period)` of `table` (columns `keyCol`, `periodCol`, `n`), only while it is
 * under `limit`: one row `[n]` when counted, none when the counter is full (or `limit` is 0). One statement,
 * so two requests at once cannot both take the last place.
 */
export function countUnder(
  table: string,
  keyCol: string,
  periodCol: string,
  key: string,
  period: string | number,
  limit: number,
): Stmt {
  return {
    sql:
      `INSERT INTO ${table} (${keyCol}, ${periodCol}, n) SELECT ?, ?, 1 WHERE ? > 0 ` +
      `ON CONFLICT (${keyCol}, ${periodCol}) DO UPDATE SET n = ${table}.n + 1 WHERE ${table}.n < ? RETURNING n`,
    args: [key, period, limit, limit],
  }
}

/** Gives back a place `countUnder` took (the call it was for did not happen). */
export function countBack(table: string, keyCol: string, periodCol: string, key: string, period: string | number): Stmt {
  return {
    sql: `UPDATE ${table} SET n = n - 1 WHERE ${keyCol} = ? AND ${periodCol} = ? AND n > 0`,
    args: [key, period],
  }
}
