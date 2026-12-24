import {
  PUSH_BODY_MAX,
  readPlan,
  readPrefs,
  type PushMessage,
  type PushPlan,
  type PushPrefs,
} from '../../src/account/pushProtocol.js'
import { bearerKey, requireAccount } from './auth.js'
import { query, type Cell, type Turso } from './db.js'
import { need, optional } from './env.js'
import { badRequest, endpoint, HttpError, isObject, json, type Deps } from './http.js'
import { b64urlDecode, sendPush, type VapidKeys } from './webpush.js'

/** Subscriptions one account may keep (a phone, a laptop…); the oldest goes first. */
export const SUBSCRIPTIONS_PER_ACCOUNT = 10
/** The reminder is sent from the reminder time until this hour (local), not in the night after. */
export const DAILY_UNTIL_HOUR = 23
/** The weekly report: Sunday from this hour (local). */
export const WEEKLY_FROM_HOUR = 18
/** Subscriptions one tick looks at. */
const TICK_MAX = 5000

const TABLE: { sql: string }[] = [
  {
    sql:
      'CREATE TABLE IF NOT EXISTS kotoba_push (endpoint TEXT PRIMARY KEY, account TEXT NOT NULL, p256dh TEXT NOT NULL, ' +
      'auth TEXT NOT NULL, prefs TEXT NOT NULL, plan TEXT, sent_day TEXT, week_sent TEXT, created INTEGER NOT NULL, updated INTEGER NOT NULL)',
  },
  { sql: 'CREATE INDEX IF NOT EXISTS kotoba_push_account ON kotoba_push (account, created)' },
]

/** The local wall clock of `tz` at `ms`. */
export function localParts(ms: number, tz: string): { day: string; hour: number; minute: number; weekday: number } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      weekday: 'short',
      hourCycle: 'h23',
    })
      .formatToParts(new Date(ms))
      .map((p) => [p.type, p.value]),
  )
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday)
  return { day: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) % 24, minute: Number(parts.minute), weekday }
}

/** YYYY-MM-DD minus `n` days (calendar arithmetic, no time zone). */
function minusDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() - n)
  return d.toISOString().slice(0, 10)
}

export interface PushRow {
  endpoint: string
  prefs: PushPrefs
  plan?: PushPlan
  sentDay?: string
  weekSent?: string
}

export interface Decision {
  daily?: { day: string; message: PushMessage }
  weekly?: { week: string; message: PushMessage }
}

/** The study day of `ms` (it starts at `dayStartsAt` local), as YYYY-MM-DD. */
export const studyDay = (ms: number, prefs: PushPrefs) => localParts(ms - prefs.dayStartsAt * 3_600_000, prefs.tz).day

/** What to send now to one subscription, if anything (pure; the tick and the tests use it). */
export function decide(row: PushRow, now: number): Decision {
  const out: Decision = {}
  const { prefs, plan } = row
  const local = localParts(now, prefs.tz)
  const [rh, rm] = prefs.remind.split(':').map(Number)
  const minutes = local.hour * 60 + local.minute

  const day = studyDay(now, prefs)
  if (prefs.daily && minutes >= rh * 60 + rm && local.hour < DAILY_UNTIL_HOUR && row.sentDay !== day && plan?.doneDay !== day) {
    const today = plan?.days.find((x) => x.day === day)
    const roadmap = plan?.roadmap?.day === day ? plan.roadmap.text : undefined
    if (today) {
      const parts = [today.reviews > 0 && `ôn ${today.reviews} thẻ`, today.newWords > 0 && `học ${today.newWords} từ mới`].filter(Boolean)
      if (parts.length > 0 || roadmap) {
        const first = parts.length > 0 ? `Hôm nay: ${parts.join(', ')}.` : ''
        const body = [first, roadmap ? `Lộ trình: ${roadmap}.` : ''].filter(Boolean).join(' ')
        out.daily = { day, message: { title: 'Đến giờ học tiếng Nhật', body, url: '#/', tag: 'daily' } }
      }
    } else {
      // The app has not sent a plan for today (not opened for a while): a plain reminder.
      out.daily = {
        day,
        message: { title: 'Đến giờ học tiếng Nhật', body: 'Mở Kotoba để xem hôm nay cần ôn gì.', url: '#/', tag: 'daily' },
      }
    }
  }

  if (prefs.weekly && local.weekday === 0 && local.hour >= WEEKLY_FROM_HOUR) {
    // The week runs Monday–Sunday: its key is its Monday.
    const week = minusDays(local.day, 6)
    if (row.weekSent !== week && plan?.week?.week === week && plan.week.text) {
      out.weekly = { week, message: { title: 'Báo cáo tuần của bạn', body: plan.week.text, url: '#/bao-cao-tuan', tag: 'weekly' } }
    }
  }
  return out
}

function vapidOf(env: Record<string, string | undefined>): VapidKeys {
  const v = need(env, 'VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY')
  return { publicKey: v.VAPID_PUBLIC_KEY, privateKey: v.VAPID_PRIVATE_KEY, subject: optional(env, 'VAPID_SUBJECT')?.trim() || 'mailto:admin@example.com' }
}

/** Constant-time comparison of two strings (the cron secret). */
function sameSecret(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a)
  const y = new TextEncoder().encode(b)
  let diff = x.length ^ y.length
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0)
  return diff === 0
}

const B64URL = /^[A-Za-z0-9_-]+$/

function readSubscription(v: unknown): { endpoint: string; p256dh: string; auth: string } {
  if (!isObject(v) || !isObject(v.keys)) throw badRequest('Send subscription { endpoint, keys: { p256dh, auth } }.')
  const ep = readEndpoint(v.endpoint)
  const { p256dh, auth } = v.keys
  if (typeof p256dh !== 'string' || !B64URL.test(p256dh) || b64urlDecode(p256dh).length !== 65) throw badRequest('keys.p256dh is not a P-256 key.')
  if (typeof auth !== 'string' || !B64URL.test(auth) || b64urlDecode(auth).length !== 16) throw badRequest('keys.auth is not 16 bytes.')
  return { endpoint: ep, p256dh, auth }
}

function readEndpoint(v: unknown): string {
  if (typeof v !== 'string' || v.length > 1000) throw badRequest('endpoint is not a URL.')
  let url: URL
  try {
    url = new URL(v)
  } catch {
    throw badRequest('endpoint is not a URL.')
  }
  if (url.protocol !== 'https:') throw badRequest('endpoint must be https.')
  return v
}

function prefsOf(v: unknown): PushPrefs {
  const p = readPrefs(v)
  if (!p) throw badRequest('Send prefs { tz, remind: "HH:MM", dayStartsAt, daily, weekly }.')
  return p
}

function planOf(v: unknown): PushPlan | undefined {
  if (v === undefined) return undefined
  const p = readPlan(v)
  if (!p) throw badRequest('plan is not valid.')
  return p
}

const parse = <T>(cell: Cell): T | undefined => {
  if (typeof cell !== 'string') return undefined
  try {
    return JSON.parse(cell) as T
  } catch {
    return undefined
  }
}

/** POST /api/push: the app's push subscription and plan, and the scheduled `tick` that sends. */
export function handlePush(request: Request, deps: Deps): Promise<Response> {
  return endpoint(request, PUSH_BODY_MAX, async (body) => {
    if (!isObject(body) || typeof body.op !== 'string') throw badRequest('Send { op }.')
    const now = deps.now?.() ?? Date.now()

    if (body.op === 'key') return json(200, { publicKey: vapidOf(deps.env).publicKey })

    const env = need(deps.env, 'TURSO_URL', 'TURSO_TOKEN')
    const db: Turso = { url: env.TURSO_URL, token: env.TURSO_TOKEN, fetch: deps.fetch }
    const run = (stmts: { sql: string; args?: Cell[] }[]) => query(db, [...TABLE, ...stmts]).then((r) => r.slice(TABLE.length))

    if (body.op === 'tick') {
      const secret = need(deps.env, 'CRON_SECRET').CRON_SECRET
      const given = /^Bearer\s+(.+)$/.exec(request.headers.get('authorization')?.trim() ?? '')?.[1] ?? ''
      if (!sameSecret(given, secret)) throw new HttpError(401, 'unauthorized', 'Wrong cron secret.')
      const vapid = vapidOf(deps.env)
      const [rows] = await run([
        { sql: 'SELECT endpoint, p256dh, auth, prefs, plan, sent_day, week_sent FROM kotoba_push LIMIT ?', args: [TICK_MAX] },
      ])
      const result = { checked: rows.length, sent: 0, gone: 0, failed: 0 }
      const writes: { sql: string; args: Cell[] }[] = []
      for (const r of rows) {
        const prefs = readPrefs(parse(r[3]))
        if (!prefs) continue
        const row: PushRow = {
          endpoint: String(r[0]),
          prefs,
          plan: readPlan(parse(r[4])),
          sentDay: typeof r[5] === 'string' ? r[5] : undefined,
          weekSent: typeof r[6] === 'string' ? r[6] : undefined,
        }
        const d = decide(row, now)
        const target = { endpoint: row.endpoint, p256dh: String(r[1]), auth: String(r[2]) }
        for (const [kind, item] of [['daily', d.daily], ['weekly', d.weekly]] as const) {
          if (!item) continue
          const outcome = await sendPush(target, item.message, vapid, { fetch: deps.fetch, now })
          if (outcome === 'gone') {
            result.gone++
            writes.push({ sql: 'DELETE FROM kotoba_push WHERE endpoint = ?', args: [row.endpoint] })
            break
          }
          if (outcome === 'failed') {
            result.failed++
            continue
          }
          result.sent++
          const key = 'day' in item ? item.day : item.week
          writes.push({ sql: `UPDATE kotoba_push SET ${kind === 'daily' ? 'sent_day' : 'week_sent'} = ? WHERE endpoint = ?`, args: [key, row.endpoint] })
        }
      }
      if (writes.length > 0) await run(writes)
      return json(200, result)
    }

    // A missing token is 401 before the database is asked.
    await bearerKey(request)
    const account = await requireAccount(db, request)

    switch (body.op) {
      case 'subscribe': {
        const sub = readSubscription(body.subscription)
        const prefs = prefsOf(body.prefs)
        const plan = planOf(body.plan)
        await run([
          {
            sql:
              'INSERT INTO kotoba_push (endpoint, account, p256dh, auth, prefs, plan, created, updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ' +
              'ON CONFLICT (endpoint) DO UPDATE SET account = excluded.account, p256dh = excluded.p256dh, auth = excluded.auth, ' +
              'prefs = excluded.prefs, plan = COALESCE(excluded.plan, kotoba_push.plan), updated = excluded.updated',
            args: [sub.endpoint, account, sub.p256dh, sub.auth, JSON.stringify(prefs), plan ? JSON.stringify(plan) : null, now, now],
          },
          {
            sql:
              'DELETE FROM kotoba_push WHERE account = ? AND endpoint NOT IN ' +
              '(SELECT endpoint FROM kotoba_push WHERE account = ? ORDER BY created DESC LIMIT ?)',
            args: [account, account, SUBSCRIPTIONS_PER_ACCOUNT],
          },
        ])
        return json(200, { ok: true })
      }
      case 'update': {
        const ep = readEndpoint(body.endpoint)
        const prefs = prefsOf(body.prefs)
        const plan = planOf(body.plan)
        const [changed] = await run([
          {
            sql:
              'UPDATE kotoba_push SET prefs = ?, plan = COALESCE(?, plan), updated = ? WHERE endpoint = ? AND account = ? RETURNING 1',
            args: [JSON.stringify(prefs), plan ? JSON.stringify(plan) : null, now, ep, account],
          },
        ])
        // known: false → the server forgot this subscription (expired, or another account took it): subscribe again.
        return json(200, { ok: true, known: changed.length > 0 })
      }
      case 'unsubscribe': {
        const ep = readEndpoint(body.endpoint)
        await run([{ sql: 'DELETE FROM kotoba_push WHERE endpoint = ? AND account = ?', args: [ep, account] }])
        return json(200, { ok: true })
      }
      case 'test': {
        const ep = readEndpoint(body.endpoint)
        const [rows] = await run([{ sql: 'SELECT p256dh, auth FROM kotoba_push WHERE endpoint = ? AND account = ?', args: [ep, account] }])
        if (rows.length === 0) throw new HttpError(404, 'not_found', 'This device is not subscribed.')
        const outcome = await sendPush(
          { endpoint: ep, p256dh: String(rows[0][0]), auth: String(rows[0][1]) },
          { title: 'Kotoba', body: 'Thông báo đẩy đã hoạt động trên máy này.', url: '#/settings', tag: 'test' } satisfies PushMessage,
          vapidOf(deps.env),
          { fetch: deps.fetch, now, ttlSeconds: 600 },
        )
        if (outcome === 'gone') await run([{ sql: 'DELETE FROM kotoba_push WHERE endpoint = ?', args: [ep] }])
        return json(200, { outcome })
      }
      default:
        throw badRequest('Unknown op.')
    }
  })
}
