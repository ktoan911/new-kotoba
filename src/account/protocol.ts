import type { PushRow, RemoteRow } from '../sync/engine'

/**
 * The contract between the app and its Vercel functions (spec 2026-12-15 accounts). Shared by the client
 * (src/account, src/sync, src/ai) and the server (api/). Every call is a JSON POST; signed-in calls send
 * `Authorization: Bearer <token>`.
 */

export const API = {
  account: '/api/account',
  sync: '/api/sync',
  ai: '/api/ai',
} as const

/** Password rules: any text of this length (code points, after NFC and trimming). */
export const PASSWORD_MIN = 4
export const PASSWORD_MAX = 200

/** Largest request body each function accepts (bytes). */
export const BODY_MAX = { account: 2 * 1024, sync: 1024 * 1024, ai: 96 * 1024 } as const

/** The model every AI call uses; the server sets it, the client never sends it. */
export const AI_MODEL = 'qwen/qwen3.8-27b'
/** AI calls each account may make per UTC day unless the server's AI_DAILY_LIMIT says otherwise. */
export const AI_DAILY_LIMIT_DEFAULT = 30

// ---- POST /api/account ----

/** Signs in with a password; `create` makes the account when there is none. */
export interface AccountRequest {
  password: string
  create: boolean
}

export interface AccountResponse {
  /** the account id: base64url(HMAC-SHA256(ACCOUNT_SECRET, password)); also the bearer credential */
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

export type SyncResponse = { ok: true } | { rows: RemoteRow[] }

/** Most rows one push may carry, and one pull may return. */
export const SYNC_PUSH_MAX = 500
export const SYNC_PULL_MAX = 500

// ---- POST /api/ai (bearer) ----

/**
 * A Groq chat-completions body without `model` (the server adds it). The server forwards only these
 * fields and answers with Groq's own status and JSON, so the client reads replies and errors (429 "try
 * again in …", "per day") exactly as from Groq.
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

// ---- errors (every function, except Groq's own errors passed through by /api/ai) ----

export type ErrorCode =
  | 'bad_request' // 400: malformed body, password too short/long
  | 'unauthorized' // 401: missing or unknown token
  | 'not_found' // 404: /api/account with create=false and no such account
  | 'too_large' // 413
  | 'rate_limited' // 429: too many sign-in attempts from this address, or the account's AI calls for today
  | 'not_configured' // 503: a server env variable is missing
  | 'server' // 500/502: Turso or Groq failed

/**
 * `{ error: { code, message } }`. For 429 the message is written like Groq's ("… per day … Please try
 * again in 3h2m.", or "… per minute … try again in 40s.") so the client's 429 parser reads it.
 */
export interface ApiError {
  error: { code: ErrorCode; message: string }
}
