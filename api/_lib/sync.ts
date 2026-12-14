import { BODY_MAX, SYNC_PULL_MAX, SYNC_PUSH_MAX, type SyncResponse } from '../../src/account/protocol.js'
import type { PushRow, RemoteRow, SyncedTable } from '../../src/sync/engine.js'
import { requireAccount } from './auth.js'
import { query, type Turso } from './db.js'
import { need } from './env.js'
import { badRequest, endpoint, isObject, json, type Deps } from './http.js'

/**
 * The synced tables, as `SYNCED` in src/sync/engine.ts (a test keeps them equal). Not imported: engine.ts
 * brings Dexie and the app's database with it.
 */
export const SYNCED_TABLES: readonly SyncedTable[] = ['decks', 'notes', 'cards', 'reviewLogs']

const ID_MAX = 200

/**
 * A newer change than the account's copy replaces it and takes the next `seq` (one sequence for the whole
 * table); an older one changes nothing. As `tursoRemote`, with the account in the key.
 */
const UPSERT =
  'INSERT INTO kotoba_account_records (account, tbl, id, data, mod, deleted, seq) VALUES (?, ?, ?, ?, ?, ?, ' +
  '(SELECT COALESCE(MAX(seq), 0) + 1 FROM kotoba_account_records)) ON CONFLICT (account, tbl, id) DO UPDATE SET ' +
  'data = excluded.data, mod = excluded.mod, deleted = excluded.deleted, seq = excluded.seq ' +
  'WHERE excluded.mod > kotoba_account_records.mod'

function pushRow(v: unknown, i: number): PushRow {
  const bad = (why: string) => badRequest(`rows[${i}]: ${why}`)
  if (!isObject(v)) throw bad('not an object')
  if (typeof v.tbl !== 'string' || !(SYNCED_TABLES as readonly string[]).includes(v.tbl)) throw bad('unknown tbl')
  if (typeof v.id !== 'string' || v.id.length === 0 || v.id.length > ID_MAX) throw bad(`id must be 1–${ID_MAX} characters`)
  if (typeof v.mod !== 'number' || !Number.isFinite(v.mod)) throw bad('mod must be a number')
  if (typeof v.deleted !== 'boolean') throw bad('deleted must be a boolean')
  if (v.data !== null && !isObject(v.data)) throw bad('data must be an object or null')
  return { tbl: v.tbl as SyncedTable, id: v.id, data: v.data, mod: v.mod, deleted: v.deleted }
}

async function push(db: Turso, account: string, rows: PushRow[]): Promise<void> {
  if (rows.length === 0) return
  const stmts = rows.map((r) => ({
    sql: UPSERT,
    args: [account, r.tbl, r.id, r.data === null ? null : JSON.stringify(r.data), r.mod, r.deleted ? 1 : 0],
  }))
  await query(db, [{ sql: 'BEGIN' }, ...stmts, { sql: 'COMMIT' }])
}

async function pull(db: Turso, account: string, after: number, limit: number): Promise<RemoteRow[]> {
  const [rows] = await query(db, [
    {
      sql:
        'SELECT tbl, id, data, mod, deleted, seq FROM kotoba_account_records ' +
        'WHERE account = ? AND seq > ? ORDER BY seq LIMIT ?',
      args: [account, after, limit],
    },
  ])
  return rows.map(([tbl, id, data, mod, deleted, seq]) => {
    let parsed: unknown = null
    if (typeof data === 'string') {
      try {
        parsed = JSON.parse(data)
      } catch {
        parsed = undefined // as tursoRemote: the engine skips a record it cannot read
      }
    }
    return { tbl: tbl as SyncedTable, id: String(id), data: parsed, mod: Number(mod), deleted: deleted === 1, seq: Number(seq) }
  })
}

/** POST /api/sync: the signed-in account's records, for `SyncEngine` (spec 2026-12-15 accounts §5.1). */
export function handleSync(request: Request, deps: Deps): Promise<Response> {
  return endpoint(request, BODY_MAX.sync, async (body) => {
    const env = need(deps.env, 'TURSO_URL', 'TURSO_TOKEN')
    const db = { url: env.TURSO_URL, token: env.TURSO_TOKEN, fetch: deps.fetch }
    const account = await requireAccount(db, request)
    if (!isObject(body)) throw badRequest('Send { op: "init" | "push" | "pull", … }.')

    if (body.op === 'init') return json(200, { ok: true } satisfies SyncResponse) // the tables exist by now
    if (body.op === 'push') {
      if (!Array.isArray(body.rows)) throw badRequest('rows must be an array.')
      if (body.rows.length > SYNC_PUSH_MAX) throw badRequest(`At most ${SYNC_PUSH_MAX} rows per push.`)
      await push(db, account, body.rows.map(pushRow))
      return json(200, { ok: true } satisfies SyncResponse)
    }
    if (body.op === 'pull') {
      const { after, limit } = body
      if (typeof after !== 'number' || !Number.isSafeInteger(after) || after < 0) {
        throw badRequest('after must be an integer ≥ 0.')
      }
      if (typeof limit !== 'number' || !Number.isSafeInteger(limit) || limit < 1 || limit > SYNC_PULL_MAX) {
        throw badRequest(`limit must be an integer from 1 to ${SYNC_PULL_MAX}.`)
      }
      return json(200, { rows: await pull(db, account, after, limit) } satisfies SyncResponse)
    }
    throw badRequest('op must be "init", "push" or "pull".')
  })
}
