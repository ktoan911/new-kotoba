import type { AgentKeyRequest, AgentKeyResponse } from '../../src/account/protocol.js'
import { accountKey, requireAccount } from './auth.js'
import { query, type Turso } from './db.js'
import { need } from './env.js'
import { badRequest, endpoint, HttpError, isObject, json, type Deps } from './http.js'
import { minuteOf, perMinuteLimited, requestBucket } from './limits.js'

/**
 * The key an account gives its app hub (Cài đặt → Tài khoản). It opens `/api/agent` only, never the sync,
 * and can be replaced or revoked without touching the password.
 */
const PREFIX = 'ktb_'
const KEY = /^Bearer\s+(ktb_[A-Za-z0-9_-]{43})$/
/** Requests to /api/agent one address may make per minute. */
export const AGENT_PER_MINUTE = 120

function newKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return PREFIX + btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

const turso = (deps: Deps): Turso => {
  const env = need(deps.env, 'TURSO_URL', 'TURSO_TOKEN')
  return { url: env.TURSO_URL, token: env.TURSO_TOKEN, fetch: deps.fetch }
}

/** POST /api/agent-key: the signed-in account's hub key. */
export function handleAgentKey(request: Request, deps: Deps): Promise<Response> {
  return endpoint(request, 1024, async (body) => {
    const db = turso(deps)
    const account = await requireAccount(db, request)
    const op = isObject(body) ? (body.op as AgentKeyRequest['op']) : undefined
    if (op === 'status') {
      const [rows] = await query(db, [{ sql: 'SELECT created_at FROM kotoba_agent_keys WHERE account = ?', args: [account] }])
      return json(200, { createdAt: rows.length ? Number(rows[0][0]) : null } satisfies AgentKeyResponse)
    }
    if (op === 'create') {
      const key = newKey()
      const now = deps.now?.() ?? Date.now()
      await query(db, [
        {
          sql:
            'INSERT INTO kotoba_agent_keys (id, account, created_at) VALUES (?, ?, ?) ' +
            'ON CONFLICT (account) DO UPDATE SET id = excluded.id, created_at = excluded.created_at',
          args: [await accountKey(key), account, now],
        },
      ])
      return json(200, { createdAt: now, key } satisfies AgentKeyResponse)
    }
    if (op === 'revoke') {
      await query(db, [{ sql: 'DELETE FROM kotoba_agent_keys WHERE account = ?', args: [account] }])
      return json(200, { createdAt: null } satisfies AgentKeyResponse)
    }
    throw badRequest('op must be "status", "create" or "revoke".')
  })
}

/** The account whose hub key the request carries; 401 without one, 429 past AGENT_PER_MINUTE. */
export async function agentAccount(request: Request, deps: Deps): Promise<{ db: Turso; account: string }> {
  const db = turso(deps)
  const key = KEY.exec(request.headers.get('authorization')?.trim() ?? '')?.[1]
  if (!key) throw new HttpError(401, 'unauthorized', 'Thiếu khóa truy cập của Kotoba.')
  const now = deps.now?.() ?? Date.now()
  const minute = minuteOf(now)
  // Counted apart from the sync's own requests from the same address.
  const [[hits], , found] = await query(db, [
    {
      sql:
        'INSERT INTO kotoba_sync_attempts (ip, minute, n) VALUES (?, ?, 1) ' +
        'ON CONFLICT (ip, minute) DO UPDATE SET n = n + 1 RETURNING n',
      args: [`agent:${requestBucket(request)}`, minute],
    },
    { sql: 'DELETE FROM kotoba_sync_attempts WHERE minute < ?', args: [minute - 1] },
    { sql: 'SELECT account FROM kotoba_agent_keys WHERE id = ?', args: [await accountKey(key)] },
  ])
  if (Number(hits?.[0] ?? 0) > AGENT_PER_MINUTE) throw perMinuteLimited(now)
  if (found.length === 0) throw new HttpError(401, 'unauthorized', 'Khóa truy cập của Kotoba không đúng hoặc đã bị thu hồi.')
  return { db, account: String(found[0][0]) }
}
