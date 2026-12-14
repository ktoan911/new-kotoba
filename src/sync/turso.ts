import type { PushRow, Remote, RemoteRow, SyncedTable } from './engine'

/**
 * A Turso (libSQL) database over its HTTP API ("Hrana over HTTP", `POST /v2/pipeline`), with plain `fetch`:
 * no SDK. The app's server (`api/`) reaches its database with `pipeline`; the browser syncs through the
 * server (`accountRemote`). `tursoRemote` talks to a Turso database directly (one store, no accounts): the
 * sync engine's tests run against it.
 */

export interface TursoConfig {
  url: string
  token: string
}

type Value =
  | { type: 'null' }
  | { type: 'integer'; value: string }
  | { type: 'float'; value: number }
  | { type: 'text'; value: string }
  | { type: 'blob'; base64: string }

export interface Stmt {
  sql: string
  args?: (string | number | null)[]
}

type StmtResult =
  | { type: 'ok'; response: { type: 'execute'; result: { rows: Value[][] } } | { type: 'close' } }
  | { type: 'error'; error: { message: string } }

/** The error the Đồng bộ section shows, in Vietnamese. */
export class SyncError extends Error {}

/** `libsql://db-org.region.turso.io` (as `turso db show --url` prints it) → `https://db-org.region.turso.io`. */
export function httpUrl(url: string): string {
  const raw = url.trim().replace(/^libsql:\/\//i, 'https://').replace(/\/+$/, '')
  let parsed: URL
  try {
    parsed = new URL(raw.includes('://') ? raw : `https://${raw}`)
  } catch {
    throw new SyncError('URL không hợp lệ. Hãy dán URL dạng libsql://….turso.io')
  }
  if (parsed.protocol !== 'https:' || !parsed.hostname.endsWith('.turso.io')) {
    throw new SyncError('URL không hợp lệ. Hãy dán URL dạng libsql://….turso.io')
  }
  return `https://${parsed.hostname}`
}

function encode(v: string | number | null): Value {
  if (v === null) return { type: 'null' }
  if (typeof v === 'number') return Number.isInteger(v) ? { type: 'integer', value: String(v) } : { type: 'float', value: v }
  return { type: 'text', value: v }
}

function decode(v: Value): string | number | null {
  switch (v.type) {
    case 'null':
      return null
    case 'integer':
      return Number(v.value)
    case 'float':
      return v.value
    case 'text':
      return v.value
    default:
      return null
  }
}

/** Runs the statements in order on one stream; returns each statement's rows. Throws `SyncError`. */
export async function pipeline(
  cfg: TursoConfig,
  stmts: Stmt[],
  fetchFn: typeof fetch = fetch,
): Promise<(string | number | null)[][][]> {
  const body = {
    baton: null,
    requests: [
      ...stmts.map((s) => ({ type: 'execute', stmt: { sql: s.sql, args: (s.args ?? []).map(encode), want_rows: true } })),
      { type: 'close' },
    ],
  }
  let res: Response
  try {
    res = await fetchFn(`${httpUrl(cfg.url)}/v2/pipeline`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cfg.token.trim()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  } catch (e) {
    if (e instanceof SyncError) throw e
    throw new SyncError('Không kết nối được Turso. Hãy kiểm tra mạng.')
  }
  if (res.status === 401 || res.status === 403) throw new SyncError('Token không đúng hoặc đã hết hạn.')
  if (res.status === 404) throw new SyncError('Không tìm thấy cơ sở dữ liệu này. Hãy kiểm tra URL.')
  if (!res.ok) throw new SyncError(`Turso trả lỗi ${res.status}. Hãy thử lại sau.`)
  const json = (await res.json()) as { results: StmtResult[] }
  return stmts.map((_, i) => {
    const r = json.results[i]
    if (!r || r.type === 'error') throw new SyncError(`Turso báo lỗi: ${r?.error.message ?? 'không có kết quả'}`)
    return r.response.type === 'execute' ? r.response.result.rows.map((row) => row.map(decode)) : []
  })
}

const TABLE = 'kotoba_records'

/**
 * One row per synced record: its JSON, the time it last changed (last write wins), whether it was
 * deleted, and `seq`, the order the server took it in (each device pulls what came after its own cursor).
 */
const INIT: Stmt[] = [
  {
    sql:
      `CREATE TABLE IF NOT EXISTS ${TABLE} (tbl TEXT NOT NULL, id TEXT NOT NULL, data TEXT, ` +
      'mod INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0, seq INTEGER NOT NULL, PRIMARY KEY (tbl, id))',
  },
  { sql: `CREATE INDEX IF NOT EXISTS ${TABLE}_seq ON ${TABLE} (seq)` },
]

/** A newer change than the server's replaces it, and takes the next `seq`; an older one changes nothing. */
const UPSERT =
  `INSERT INTO ${TABLE} (tbl, id, data, mod, deleted, seq) VALUES (?, ?, ?, ?, ?, ` +
  `(SELECT COALESCE(MAX(seq), 0) + 1 FROM ${TABLE})) ON CONFLICT (tbl, id) DO UPDATE SET ` +
  `data = excluded.data, mod = excluded.mod, deleted = excluded.deleted, seq = excluded.seq ` +
  `WHERE excluded.mod > ${TABLE}.mod`

export function tursoRemote(cfg: TursoConfig, fetchFn: typeof fetch = (...a) => fetch(...a)): Remote {
  return {
    async init() {
      await pipeline(cfg, INIT, fetchFn)
    },
    async push(rows: PushRow[]) {
      if (rows.length === 0) return
      const stmts = rows.map((r) => ({
        sql: UPSERT,
        args: [r.tbl, r.id, r.data === null ? null : JSON.stringify(r.data), r.mod, r.deleted ? 1 : 0],
      }))
      await pipeline(cfg, [{ sql: 'BEGIN' }, ...stmts, { sql: 'COMMIT' }], fetchFn)
    },
    async pull(after: number, limit: number): Promise<RemoteRow[]> {
      const [rows] = await pipeline(
        cfg,
        [{ sql: `SELECT tbl, id, data, mod, deleted, seq FROM ${TABLE} WHERE seq > ? ORDER BY seq LIMIT ?`, args: [after, limit] }],
        fetchFn,
      )
      return rows.map(([tbl, id, data, mod, deleted, seq]) => {
        let parsed: unknown = null
        if (typeof data === 'string') {
          try {
            parsed = JSON.parse(data)
          } catch {
            parsed = undefined
          }
        }
        return {
          tbl: tbl as SyncedTable,
          id: String(id),
          data: parsed,
          mod: Number(mod),
          deleted: deleted === 1,
          seq: Number(seq),
        }
      })
    },
  }
}
