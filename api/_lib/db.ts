import { pipeline, type Stmt } from '../../src/sync/turso.js'

/** The server's Turso database (spec 2026-12-15 accounts §5.1), through the app's own `pipeline`. */
export interface Turso {
  url: string
  token: string
  fetch: typeof fetch
}

export type Cell = string | number | null

/**
 * `account` / `id` of an account is always its key, base64url(SHA-256(token)) (auth.ts `accountKey`), never
 * the token. In `kotoba_ai_usage` the account '*' is the whole app's count (no key can be '*').
 */
const SCHEMA: Stmt[] = [
  { sql: 'CREATE TABLE IF NOT EXISTS kotoba_accounts (id TEXT PRIMARY KEY, created_at INTEGER NOT NULL)' },
  {
    sql:
      'CREATE TABLE IF NOT EXISTS kotoba_account_records (account TEXT NOT NULL, tbl TEXT NOT NULL, id TEXT NOT NULL, ' +
      'data TEXT, mod INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0, seq INTEGER NOT NULL, ' +
      'PRIMARY KEY (account, tbl, id))',
  },
  { sql: 'CREATE INDEX IF NOT EXISTS kotoba_account_records_seq ON kotoba_account_records (account, seq)' },
  // MAX(seq) over the whole table on every push: this index makes it a lookup instead of a scan.
  { sql: 'CREATE INDEX IF NOT EXISTS kotoba_account_records_gseq ON kotoba_account_records (seq)' },
  { sql: 'CREATE TABLE IF NOT EXISTS kotoba_ai_usage (account TEXT, day TEXT, n INTEGER, PRIMARY KEY (account, day))' },
  // `ip` in the rate-limit tables is an address bucket (limits.ts `ipBucket`: IPv6 by /64).
  {
    sql: 'CREATE TABLE IF NOT EXISTS kotoba_login_attempts (ip TEXT, minute INTEGER, n INTEGER, PRIMARY KEY (ip, minute))',
  },
  {
    sql: 'CREATE TABLE IF NOT EXISTS kotoba_account_creations (ip TEXT, day TEXT, n INTEGER, PRIMARY KEY (ip, day))',
  },
  {
    sql: 'CREATE TABLE IF NOT EXISTS kotoba_sync_attempts (ip TEXT, minute INTEGER, n INTEGER, PRIMARY KEY (ip, minute))',
  },
  // How many rows each account has in kotoba_account_records (for SYNC_ACCOUNT_MAX_ROWS), kept by each push so
  // a push does not count them all. It may count high (see sync.ts); near the cap a push counts them again.
  { sql: 'CREATE TABLE IF NOT EXISTS kotoba_account_rows (account TEXT PRIMARY KEY, n INTEGER NOT NULL)' },
  // The key of the owner's app hub (agentKey.ts), one per account: only its SHA-256 is kept.
  {
    sql: 'CREATE TABLE IF NOT EXISTS kotoba_agent_keys (id TEXT PRIMARY KEY, account TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL)',
  },
]

/** Databases whose tables exist already, per `fetch` (one per process in production, one per fake in tests). */
const ready = new WeakMap<typeof fetch, Set<string>>()

/**
 * Runs the statements in order on one stream and returns each one's rows. The first call of a process
 * also creates the tables (in the same request). Throws `SyncError` when Turso fails.
 */
export async function query(db: Turso, stmts: Stmt[]): Promise<Cell[][][]> {
  const done = ready.get(db.fetch)?.has(db.url) === true
  const results = await pipeline({ url: db.url, token: db.token }, done ? stmts : [...SCHEMA, ...stmts], db.fetch)
  if (done) return results
  const set = ready.get(db.fetch) ?? new Set<string>()
  set.add(db.url)
  ready.set(db.fetch, set)
  return results.slice(SCHEMA.length)
}
