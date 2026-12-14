import {
  ACCOUNT_CREATE_DAILY_LIMIT_DEFAULT,
  BODY_MAX,
  PASSWORD_MAX,
  PASSWORD_MIN,
  type AccountResponse,
} from '../../src/account/protocol.js'
import { accountId, accountKey, normalizePassword } from './auth.js'
import { query } from './db.js'
import { need, optional, wholeNumber } from './env.js'
import { badRequest, endpoint, HttpError, isObject, json, type Deps } from './http.js'
import { countUnder, DAY_MS, minuteOf, perMinuteLimited, requestBucket, untilUtcMidnight, utcDay } from './limits.js'

/** Sign-in requests one address may make per minute (each counts, right or wrong). */
export const LOGIN_PER_MINUTE = 10

/** ACCOUNT_CREATE_DAILY_LIMIT when it is a whole number ≥ 0, else the default. */
export const createLimit = (env: Record<string, string | undefined>) =>
  wholeNumber(env, 'ACCOUNT_CREATE_DAILY_LIMIT', ACCOUNT_CREATE_DAILY_LIMIT_DEFAULT)

/** POST /api/account: sign in with a password, or create its account (spec 2026-12-15 accounts §5.1). */
export function handleAccount(request: Request, deps: Deps): Promise<Response> {
  return endpoint(request, BODY_MAX.account, async (body) => {
    const env = need(deps.env, 'TURSO_URL', 'TURSO_TOKEN', 'ACCOUNT_SECRET')
    if (!isObject(body) || typeof body.password !== 'string' || typeof body.create !== 'boolean') {
      throw badRequest('Send { password: string, create: boolean }.')
    }
    const length = [...normalizePassword(body.password)].length
    if (length < PASSWORD_MIN) throw badRequest(`The password needs at least ${PASSWORD_MIN} characters.`)
    if (length > PASSWORD_MAX) throw badRequest(`The password may have at most ${PASSWORD_MAX} characters.`)

    const db = { url: env.TURSO_URL, token: env.TURSO_TOKEN, fetch: deps.fetch }
    const token = await accountId(env.ACCOUNT_SECRET, body.password)
    const key = await accountKey(token)
    const ip = requestBucket(request)
    const now = deps.now?.() ?? Date.now()
    const minute = minuteOf(now)
    const [[attempts], , found] = await query(db, [
      {
        sql:
          'INSERT INTO kotoba_login_attempts (ip, minute, n) VALUES (?, ?, 1) ' +
          'ON CONFLICT (ip, minute) DO UPDATE SET n = n + 1 RETURNING n',
        args: [ip, minute],
      },
      { sql: 'DELETE FROM kotoba_login_attempts WHERE minute < ?', args: [minute - 1] },
      { sql: 'SELECT 1 FROM kotoba_accounts WHERE id = ?', args: [key] },
    ])
    if (Number(attempts?.[0] ?? 0) > LOGIN_PER_MINUTE) throw perMinuteLimited(now)

    const legacyPassword = optional(deps.env, 'LEGACY_PASSWORD')
    const legacy = legacyPassword !== undefined && token === (await accountId(env.ACCOUNT_SECRET, legacyPassword))
    if (found.length > 0) return json(200, { token, created: false, legacy } satisfies AccountResponse)
    if (!body.create) throw new HttpError(404, 'not_found', 'There is no account with this password.')

    // A new account: at most ACCOUNT_CREATE_DAILY_LIMIT per address per UTC day (signing in is not counted).
    const day = utcDay(now)
    const [counted] = await query(db, [
      countUnder('kotoba_account_creations', 'ip', 'day', ip, day, createLimit(deps.env)),
      { sql: 'DELETE FROM kotoba_account_creations WHERE day < ?', args: [utcDay(now - DAY_MS)] },
    ])
    if (counted.length === 0) {
      throw new HttpError(
        429,
        'rate_limited',
        `Rate limit reached on account creation per day. Please try again in ${untilUtcMidnight(now)}.`,
      )
    }
    const [inserted] = await query(db, [
      {
        sql: 'INSERT INTO kotoba_accounts (id, created_at) VALUES (?, ?) ON CONFLICT (id) DO NOTHING RETURNING id',
        args: [key, now],
      },
    ])
    return json(200, { token, created: inserted.length > 0, legacy } satisfies AccountResponse)
  })
}
