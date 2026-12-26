import {
  BODY_MAX,
  SYNC_ACCOUNT_MAX_ROWS_DEFAULT,
  SYNC_PER_MINUTE,
  SYNC_PULL_MAX,
  SYNC_PULL_MAX_BYTES,
  SYNC_PUSH_MAX,
  SYNC_ROW_MAX_BYTES,
  type SkippedRow,
  type SyncResponse,
} from '../../src/account/protocol.js'
import type { PushRow, RemoteRow, SyncedTable } from '../../src/sync/engine.js'
import type { Stmt } from '../../src/sync/turso.js'
import { bearerKey, unknownAccount } from './auth.js'
import { query, type Cell, type Turso } from './db.js'
import { need, wholeNumber } from './env.js'
import { badRequest, endpoint, HttpError, isObject, json, type Deps } from './http.js'
import { minuteOf, perMinuteLimited, requestBucket } from './limits.js'

/**
 * The synced tables, as `SYNCED` in src/sync/engine.ts (a test keeps them equal). Not imported: engine.ts
 * brings Dexie and the app's database with it.
 */
export const SYNCED_TABLES: readonly SyncedTable[] = ['decks', 'notes', 'cards', 'reviewLogs', 'prefs']

const ID_MAX = 200

/** SYNC_ACCOUNT_MAX_ROWS when it is a whole number ≥ 0, else the default. */
export const accountMaxRows = (env: Record<string, string | undefined>) =>
  wholeNumber(env, 'SYNC_ACCOUNT_MAX_ROWS', SYNC_ACCOUNT_MAX_ROWS_DEFAULT)

/**
 * A newer change than the account's copy replaces it and takes the next `seq` (one sequence for the whole
 * table); an older one changes nothing. As `tursoRemote`, with the account in the key.
 */
const UPSERT =
  'INSERT INTO kotoba_account_records (account, tbl, id, data, mod, deleted, seq) VALUES (?, ?, ?, ?, ?, ?, ' +
  '(SELECT COALESCE(MAX(seq), 0) + 1 FROM kotoba_account_records)) ON CONFLICT (account, tbl, id) DO UPDATE SET ' +
  'data = excluded.data, mod = excluded.mod, deleted = excluded.deleted, seq = excluded.seq ' +
  'WHERE excluded.mod > kotoba_account_records.mod'

const utf8Bytes = (s: string) => new TextEncoder().encode(s).byteLength

/** A valid pushed row, with its `data` as the JSON to store. */
interface Incoming extends PushRow {
  json: string | null
}

function pushRow(v: unknown, i: number): Incoming {
  const bad = (why: string) => badRequest(`rows[${i}]: ${why}`)
  if (!isObject(v)) throw bad('not an object')
  if (typeof v.tbl !== 'string' || !(SYNCED_TABLES as readonly string[]).includes(v.tbl)) throw bad('unknown tbl')
  if (typeof v.id !== 'string' || v.id.length === 0 || v.id.length > ID_MAX) throw bad(`id must be 1–${ID_MAX} characters`)
  if (typeof v.mod !== 'number' || !Number.isFinite(v.mod)) throw bad('mod must be a number')
  if (typeof v.deleted !== 'boolean') throw bad('deleted must be a boolean')
  if (v.data !== null && !isObject(v.data)) throw bad('data must be an object or null')
  const json = v.data === null ? null : JSON.stringify(v.data)
  return { tbl: v.tbl as SyncedTable, id: v.id, data: v.data, mod: v.mod, deleted: v.deleted, json }
}

/** The request after its account is known: its rows of the extra statements given to `gate`. */
interface Gate {
  account: string
  extra: Cell[][][]
}

/**
 * One round trip before any work: counts the request against SYNC_PER_MINUTE for its address (429 past it),
 * checks the account (401), and runs `extra` (reads the op needs) on the way.
 */
async function gate(db: Turso, request: Request, account: string, now: number, extra: Stmt[]): Promise<Gate> {
  const minute = minuteOf(now)
  const [[hits], , found, ...rest] = await query(db, [
    {
      sql:
        'INSERT INTO kotoba_sync_attempts (ip, minute, n) VALUES (?, ?, 1) ' +
        'ON CONFLICT (ip, minute) DO UPDATE SET n = n + 1 RETURNING n',
      args: [requestBucket(request), minute],
    },
    { sql: 'DELETE FROM kotoba_sync_attempts WHERE minute < ?', args: [minute - 1] },
    { sql: 'SELECT 1 FROM kotoba_accounts WHERE id = ?', args: [account] },
    ...extra,
  ])
  if (Number(hits?.[0] ?? 0) > SYNC_PER_MINUTE) throw perMinuteLimited(now)
  if (found.length === 0) throw unknownAccount()
  return { account, extra: rest }
}

/** The pushed rows' keys, each once. */
function keysOf(rows: Incoming[]): [SyncedTable, string][] {
  const seen = new Map<string, [SyncedTable, string]>()
  for (const r of rows) seen.set(`${r.tbl}\u0000${r.id}`, [r.tbl, r.id])
  return [...seen.values()]
}

/** The reads a push needs: the account's row count as kept, and how many of the pushed keys it has already. */
function pushReads(account: string, keys: [SyncedTable, string][]): Stmt[] {
  if (keys.length === 0) return []
  return [
    { sql: 'SELECT n FROM kotoba_account_rows WHERE account = ?', args: [account] },
    {
      sql:
        'SELECT COUNT(*) FROM kotoba_account_records WHERE account = ? AND (tbl, id) IN ' +
        `(VALUES ${keys.map(() => '(?, ?)').join(', ')})`,
      args: [account, ...keys.flat()],
    },
  ]
}

/** Counts the account's rows for real (the kept count may run high) and keeps that count. */
async function recount(db: Turso, account: string): Promise<number> {
  const [[row]] = await query(db, [
    {
      sql:
        'INSERT INTO kotoba_account_rows (account, n) SELECT ?, COUNT(*) FROM kotoba_account_records WHERE account = ? ' +
        'ON CONFLICT (account) DO UPDATE SET n = excluded.n RETURNING n',
      args: [account, account],
    },
  ])
  return Number(row?.[0] ?? 0)
}

/**
 * Saves `rows` for the account in one BEGIN…COMMIT pipeline, unless the rows it would add take the account
 * past `maxRows` (413, nothing saved).
 *
 * Hrana runs a pipeline's statements one by one: when one fails mid-batch, the others still run and COMMIT
 * keeps them, so a push can be saved in part. That is harmless: each upsert is idempotent (a row lands only
 * when its `mod` is newer), and the client, which sees the error, pushes the same rows again. The kept row
 * count may then run high (rows counted, not saved, counted again); near the cap `recount` corrects it.
 */
async function push(db: Turso, g: Gate, rows: Incoming[], fresh: number, kept: number, maxRows: number): Promise<void> {
  if (rows.length === 0) return
  if (fresh > 0 && kept + fresh > maxRows) {
    const stored = await recount(db, g.account)
    if (stored + fresh > maxRows) {
      throw new HttpError(
        413,
        'too_large',
        `This account may keep at most ${maxRows} rows and has ${stored}; this push would add ${fresh}. ` +
          'Nothing from it was saved.',
      )
    }
  }
  const stmts: Stmt[] = rows.map((r) => ({
    sql: UPSERT,
    args: [g.account, r.tbl, r.id, r.json, r.mod, r.deleted ? 1 : 0],
  }))
  if (fresh > 0) {
    stmts.push({
      sql: 'INSERT INTO kotoba_account_rows (account, n) VALUES (?, ?) ON CONFLICT (account) DO UPDATE SET n = n + excluded.n',
      args: [g.account, fresh],
    })
  }
  await query(db, [{ sql: 'BEGIN' }, ...stmts, { sql: 'COMMIT' }])
}

/**
 * Saves rows the server made itself (the hub's agent, agent.ts) as a device's push would: same cap, same
 * "newer `mod` wins", so every device pulls them on its next sync.
 */
export async function saveRows(db: Turso, account: string, rows: PushRow[], maxRows: number): Promise<void> {
  const incoming = rows.map((r) => ({ ...r, json: r.data === null ? null : JSON.stringify(r.data) }))
  const keys = keysOf(incoming)
  const [kept, have] = await query(db, pushReads(account, keys))
  const fresh = keys.length - Number(have?.[0]?.[0] ?? 0)
  await push(db, { account, extra: [] }, incoming, fresh, Number(kept?.[0]?.[0] ?? 0), maxRows)
}

/** `{"rows":[]}` around the rows, and a comma between two. */
const PAGE_FRAME = utf8Bytes(JSON.stringify({ rows: [] }))

/**
 * Up to `limit` rows after `after`, while the page's JSON stays within SYNC_PULL_MAX_BYTES (a Vercel answer
 * may be at most 4.5 MB). The first row always goes in, so a page is never empty while rows follow.
 */
async function pull(db: Turso, account: string, after: number, limit: number): Promise<RemoteRow[]> {
  const [rows] = await query(db, [
    {
      sql:
        'SELECT tbl, id, data, mod, deleted, seq FROM kotoba_account_records ' +
        'WHERE account = ? AND seq > ? ORDER BY seq LIMIT ?',
      args: [account, after, limit],
    },
  ])
  const page: RemoteRow[] = []
  let size = PAGE_FRAME
  for (const [tbl, id, data, mod, deleted, seq] of rows) {
    let parsed: unknown = null
    if (typeof data === 'string') {
      try {
        parsed = JSON.parse(data)
      } catch {
        parsed = undefined // as tursoRemote: the engine skips a record it cannot read
      }
    }
    const row: RemoteRow = {
      tbl: tbl as SyncedTable,
      id: String(id),
      data: parsed,
      mod: Number(mod),
      deleted: deleted === 1,
      seq: Number(seq),
    }
    size += utf8Bytes(JSON.stringify(row)) + (page.length > 0 ? 1 : 0)
    if (page.length > 0 && size > SYNC_PULL_MAX_BYTES) break
    page.push(row)
  }
  return page
}

/** POST /api/sync: the signed-in account's records, for `SyncEngine` (spec 2026-12-15 accounts §5.1). */
export function handleSync(request: Request, deps: Deps): Promise<Response> {
  return endpoint(request, BODY_MAX.sync, async (body) => {
    const env = need(deps.env, 'TURSO_URL', 'TURSO_TOKEN')
    const db = { url: env.TURSO_URL, token: env.TURSO_TOKEN, fetch: deps.fetch }
    const account = await bearerKey(request)
    const now = deps.now?.() ?? Date.now()
    if (!isObject(body)) throw badRequest('Send { op: "init" | "push" | "pull", … }.')

    if (body.op === 'init') {
      await gate(db, request, account, now, [])
      return json(200, { ok: true } satisfies SyncResponse) // the tables exist by now
    }
    if (body.op === 'push') {
      if (!Array.isArray(body.rows)) throw badRequest('rows must be an array.')
      if (body.rows.length > SYNC_PUSH_MAX) throw badRequest(`At most ${SYNC_PUSH_MAX} rows per push.`)
      const all = body.rows.map(pushRow)
      const skipped: SkippedRow[] = []
      const rows = all.filter((r) => {
        const fits = r.json === null || utf8Bytes(r.json) <= SYNC_ROW_MAX_BYTES
        if (!fits) skipped.push({ tbl: r.tbl, id: r.id })
        return fits
      })
      const keys = keysOf(rows)
      const g = await gate(db, request, account, now, pushReads(account, keys))
      const [kept, have] = g.extra
      const fresh = keys.length - Number(have?.[0]?.[0] ?? 0)
      await push(db, g, rows, fresh, Number(kept?.[0]?.[0] ?? 0), accountMaxRows(deps.env))
      return json(200, (skipped.length > 0 ? { ok: true, skipped } : { ok: true }) satisfies SyncResponse)
    }
    if (body.op === 'pull') {
      const { after, limit } = body
      if (typeof after !== 'number' || !Number.isSafeInteger(after) || after < 0) {
        throw badRequest('after must be an integer ≥ 0.')
      }
      if (typeof limit !== 'number' || !Number.isSafeInteger(limit) || limit < 1 || limit > SYNC_PULL_MAX) {
        throw badRequest(`limit must be an integer from 1 to ${SYNC_PULL_MAX}.`)
      }
      await gate(db, request, account, now, [])
      return json(200, { rows: await pull(db, account, after, limit) } satisfies SyncResponse)
    }
    throw badRequest('op must be "init", "push" or "pull".')
  })
}
