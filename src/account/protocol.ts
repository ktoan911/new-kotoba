import type { PushRow, RemoteRow, SyncedTable } from '../sync/engine'

/**
 * The contract between the app and its Vercel functions (spec 2026-12-15 accounts). Shared by the client
 * (src/account, src/sync, src/ai) and the server (api/). Every call is a JSON POST; signed-in calls send
 * `Authorization: Bearer <token>`.
 */

export const API = {
  account: '/api/account',
  sync: '/api/sync',
  ai: '/api/ai',
  agentKey: '/api/agent-key',
} as const

/** Password rules: any text of this length (code points, after NFC and trimming). */
export const PASSWORD_MIN = 4
export const PASSWORD_MAX = 200

/**
 * Largest request body each function accepts (bytes); Vercel itself refuses bodies over 4.5 MB. An AI call
 * may carry up to three pictures of at most 1,000,000 characters each (src/features/assistant/image.ts).
 */
export const BODY_MAX = { account: 2 * 1024, sync: 4 * 1024 * 1024, ai: 4 * 1024 * 1024 } as const

/** The model every AI call uses; the server sets it, the client never sends it. */
export const AI_MODEL = 'Qwen/Qwen4-35B-A3B'
/**
 * AI calls each account may make per UTC day: no cap (null) unless the server's AI_DAILY_LIMIT sets one.
 */
export const AI_DAILY_LIMIT_DEFAULT: number | null = null
/**
 * AI calls all accounts together may make per UTC day: no cap (null) unless the server's AI_GLOBAL_DAILY_LIMIT
 * sets one (to keep the DeepInfra bill in hand).
 */
export const AI_GLOBAL_DAILY_LIMIT_DEFAULT: number | null = null
/** New accounts one address (an IPv6 /64) may create per UTC day unless ACCOUNT_CREATE_DAILY_LIMIT says otherwise. */
export const ACCOUNT_CREATE_DAILY_LIMIT_DEFAULT = 5

// ---- POST /api/account ----

/** Signs in with a password; `create` makes the account when there is none. */
export interface AccountRequest {
  password: string
  create: boolean
}

export interface AccountResponse {
  /**
   * base64url(HMAC-SHA256(ACCOUNT_SECRET, password)): the bearer credential. The server keeps only
   * base64url(SHA-256(token)) as the account's key, so its database alone does not sign anyone in.
   */
  token: string
  created: boolean
  /** this is the owner's account (LEGACY_PASSWORD): it takes over the data already on each device */
  legacy: boolean
}

// ---- POST /api/sync (bearer) ----

export type SyncRequest =
  | { op: 'init' }
  | { op: 'push'; rows: PushRow[] }
  | { op: 'pull'; after: number; limit: number }

/** A pushed row the server did not keep (its `data` JSON is over `SYNC_ROW_MAX_BYTES`); pushing it again will not help. */
export interface SkippedRow {
  tbl: SyncedTable
  id: string
}

/**
 * `init` and `push` → `{ ok: true }`; a push lists the rows it did not keep in `skipped` (only when there are
 * some; the others were saved). `pull` → `{ rows }`, in `seq` order: at most `limit` rows and about
 * `SYNC_PULL_MAX_BYTES` of JSON, so a page may hold fewer than `limit` rows even when more follow. Keep
 * pulling (after the last `seq`) until a page comes back empty.
 */
export type SyncResponse = { ok: true; skipped?: SkippedRow[] } | { rows: RemoteRow[] }

/** Most rows one push may carry, and one pull may return. */
export const SYNC_PUSH_MAX = 500
export const SYNC_PULL_MAX = 500
/** Largest `data` JSON (UTF-8 bytes) of one pushed row; a larger row comes back in `skipped`. */
export const SYNC_ROW_MAX_BYTES = 512 * 1024
/** A pull page stops adding rows once its JSON would pass this many bytes (it always has at least one row). */
export const SYNC_PULL_MAX_BYTES = 3_000_000
/** Sync requests one address (an IPv6 /64) may make per minute; more → 429 "per minute … try again in Ns". */
export const SYNC_PER_MINUTE = 120
/**
 * Rows (records, deleted ones included) one account may keep unless the server's SYNC_ACCOUNT_MAX_ROWS says
 * otherwise. A push that would add rows past it is refused whole: 413 `too_large`.
 */
export const SYNC_ACCOUNT_MAX_ROWS_DEFAULT = 1_000_000

// ---- POST /api/ai (bearer) ----

/**
 * An OpenAI-style chat-completions body without `model` (the server adds it). The server forwards only
 * these fields to DeepInfra (`max_completion_tokens` as `max_tokens`, thinking off) and answers with
 * DeepInfra's own status and JSON.
 */
export interface AiProxyRequest {
  messages: unknown[]
  tools?: unknown[]
  tool_choice?: 'auto' | 'none'
  temperature?: number
  /** capped at 1000 by the server */
  max_completion_tokens: number
  response_format?: unknown
  stream?: false
}

// ---- POST /api/agent-key (bearer) ----

/** The account's key for the app hub (`/api/agent`): whether there is one, a new one (the old stops working), or none. */
export type AgentKeyRequest = { op: 'status' | 'create' | 'revoke' }
/** `key` only in the answer to `create`: the server keeps its SHA-256, so it cannot show it again. */
export interface AgentKeyResponse {
  createdAt: number | null
  key?: string
}

// ---- errors (every function, except DeepInfra's own errors passed through by /api/ai) ----

export type ErrorCode =
  | 'bad_request' // 400: malformed body, password too short/long
  | 'unauthorized' // 401: missing or unknown token
  | 'not_found' // 404: /api/account with create=false and no such account
  | 'conflict' // 409: /api/agent: the word changed since it was proposed
  | 'too_large' // 413: body over BODY_MAX, or a push past the account's stored-row cap
  // 429: too many sign-in attempts, new accounts or sync requests from this address; the account's or the
  // whole app's AI calls for today
  | 'rate_limited'
  | 'not_configured' // 503: a server env variable is missing, or the server's DeepInfra key is not valid (or out of credit)
  | 'server' // 500/502: Turso or DeepInfra failed

/**
 * `{ error: { code, message } }`. For 429 the message is written in one shape ("… per day … Please try
 * again in 3h2m.", or "… per minute … try again in 40s.") so the client's 429 parser reads it:
 * - "Rate limit reached on requests per minute. Please try again in 37s." (sign-in, sync)
 * - "Rate limit reached on account creation per day. Please try again in 5h12m."
 * - "Rate limit reached on requests per day (RPD) for this account: Limit 30. Please try again in 5h12m."
 * - "Rate limit reached on requests per day (RPD) for this app: Limit 90. Please try again in 5h12m."
 */
export interface ApiError {
  error: { code: ErrorCode; message: string }
}
