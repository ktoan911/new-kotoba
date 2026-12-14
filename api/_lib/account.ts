import { BODY_MAX, PASSWORD_MAX, PASSWORD_MIN, type AccountResponse } from '../../src/account/protocol.js'
import { accountId, normalizePassword } from './auth.js'
import { query } from './db.js'
import { need, optional } from './env.js'
import { badRequest, endpoint, HttpError, isObject, json, type Deps } from './http.js'

/** Sign-in requests one address may make per minute (each counts, right or wrong). */
export const LOGIN_PER_MINUTE = 10

/** The client's address as Vercel passes it: the first `x-forwarded-for` entry. */
export function clientIp(request: Request): string {
  const first = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
  return first ? first.slice(0, 100) : 'unknown'
}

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
    const now = deps.now?.() ?? Date.now()
    const minute = Math.floor(now / 60_000)
    const [[attempts], , found] = await query(db, [
      {
        sql:
          'INSERT INTO kotoba_login_attempts (ip, minute, n) VALUES (?, ?, 1) ' +
          'ON CONFLICT (ip, minute) DO UPDATE SET n = n + 1 RETURNING n',
        args: [clientIp(request), minute],
      },
      { sql: 'DELETE FROM kotoba_login_attempts WHERE minute < ?', args: [minute - 1] },
      { sql: 'SELECT 1 FROM kotoba_accounts WHERE id = ?', args: [token] },
    ])
    if (Number(attempts?.[0] ?? 0) > LOGIN_PER_MINUTE) {
      const wait = Math.max(1, Math.ceil(((minute + 1) * 60_000 - now) / 1000))
      throw new HttpError(429, 'rate_limited', `Rate limit reached on requests per minute. Please try again in ${wait}s.`)
    }

    const legacyPassword = optional(deps.env, 'LEGACY_PASSWORD')
    const legacy = legacyPassword !== undefined && token === (await accountId(env.ACCOUNT_SECRET, legacyPassword))
    if (found.length > 0) return json(200, { token, created: false, legacy } satisfies AccountResponse)
    if (!body.create) throw new HttpError(404, 'not_found', 'There is no account with this password.')

    const [inserted] = await query(db, [
      {
        sql: 'INSERT INTO kotoba_accounts (id, created_at) VALUES (?, ?) ON CONFLICT (id) DO NOTHING RETURNING id',
        args: [token, now],
      },
    ])
    return json(200, { token, created: inserted.length > 0, legacy } satisfies AccountResponse)
  })
}
