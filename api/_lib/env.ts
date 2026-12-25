import { httpUrl } from '../../src/sync/turso.js'
import { HttpError } from './http.js'

/** The server's settings (Vercel → Settings → Environment Variables; `.env.local` for `npm run dev`). */
export type EnvName =
  | 'TURSO_URL'
  | 'TURSO_TOKEN'
  | 'ACCOUNT_SECRET'
  | 'DEEPINFRA_API_KEY'
  | 'LEGACY_PASSWORD'
  | 'AI_DAILY_LIMIT'
  | 'AI_GLOBAL_DAILY_LIMIT'
  | 'ACCOUNT_CREATE_DAILY_LIMIT'
  | 'SYNC_ACCOUNT_MAX_ROWS'
  | 'VAPID_PUBLIC_KEY'
  | 'VAPID_PRIVATE_KEY'
  | 'VAPID_SUBJECT'
  | 'CRON_SECRET'
  | 'VERCEL_GIT_REPO_OWNER'
  | 'VERCEL_GIT_REPO_SLUG'

/** The variables a function needs; a missing or empty one is 503 `not_configured`. */
export function need<K extends EnvName>(env: Record<string, string | undefined>, ...names: K[]): Record<K, string> {
  const out = {} as Record<K, string>
  const missing = names.filter((n) => !env[n]?.trim())
  if (missing.length > 0) {
    throw new HttpError(503, 'not_configured', `The server is missing ${missing.join(', ')}.`)
  }
  for (const n of names) out[n] = env[n]!.trim()
  if ('TURSO_URL' in out) {
    try {
      httpUrl(out.TURSO_URL as string)
    } catch {
      throw new HttpError(503, 'not_configured', 'The server TURSO_URL is not a libsql://….turso.io URL.')
    }
  }
  return out
}

/** An optional variable: undefined when missing or empty (not trimmed: it may be a password). */
export function optional(env: Record<string, string | undefined>, name: EnvName): string | undefined {
  const v = env[name]
  return v ? v : undefined
}

/** An optional whole number ≥ 0 (a limit): `fallback` when missing or not one. */
/** A daily cap: `name` when it is a whole number ≥ 0, else `fallback` (null: no cap). */
export function capOf(env: Record<string, string | undefined>, name: EnvName, fallback: number | null): number | null {
  const raw = optional(env, name)?.trim()
  return raw && /^\d+$/.test(raw) ? Number(raw) : fallback
}

export function wholeNumber(env: Record<string, string | undefined>, name: EnvName, fallback: number): number {
  const raw = optional(env, name)?.trim()
  return raw && /^\d+$/.test(raw) ? Number(raw) : fallback
}
