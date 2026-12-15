import { useMemo, useSyncExternalStore } from 'react'
import { API, PASSWORD_MAX, PASSWORD_MIN, type AccountRequest, type AccountResponse, type ApiError } from './protocol'

/**
 * The account this device is signed in to (spec 2026-12-15 accounts). Only the token is kept (it is the
 * credential, like the password it comes from); signing out forgets it. Each account has its own local
 * database; the owner's account (`legacy`) uses the database every device already has.
 */

export interface Account {
  token: string
  legacy: boolean
}

export const ACCOUNT_KEY = 'kotoba.account'
/** The database every device had before accounts: it belongs to the owner's account. */
export const LEGACY_DB = 'kotoba'

const listeners = new Set<() => void>()

function parse(raw: string | null): Account | null {
  if (!raw) return null
  try {
    const v = JSON.parse(raw) as Partial<Account> | null
    return typeof v?.token === 'string' && /^[A-Za-z0-9_-]{20,}$/.test(v.token) ? { token: v.token, legacy: v.legacy === true } : null
  } catch {
    return null
  }
}

function raw(): string | null {
  try {
    return localStorage.getItem(ACCOUNT_KEY)
  } catch {
    return null
  }
}

export function getAccount(): Account | null {
  return parse(raw())
}

export function setAccount(a: Account): void {
  localStorage.setItem(ACCOUNT_KEY, JSON.stringify(a))
  for (const l of listeners) l()
}

export function clearAccount(): void {
  try {
    localStorage.removeItem(ACCOUNT_KEY)
  } catch {
    // nothing stored
  }
  for (const l of listeners) l()
}

function subscribe(on: () => void): () => void {
  listeners.add(on)
  const onStorage = (e: StorageEvent) => {
    if (e.key === ACCOUNT_KEY || e.key === null) on()
  }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(on)
    window.removeEventListener('storage', onStorage)
  }
}

/** The signed-in account; follows sign-in and sign-out here and in other tabs. */
export function useAccount(): Account | null {
  const r = useSyncExternalStore(subscribe, raw, () => null)
  return useMemo(() => parse(r), [r])
}

/** The local database of an account: the owner's keeps the old one, others get their own. */
export function dbNameFor(a: Account): string {
  return a.legacy ? LEGACY_DB : `kotoba-${a.token.slice(0, 16)}`
}

/** `Authorization` for the signed-in calls; throws when signed out. */
export function authHeader(): { Authorization: string } {
  const a = getAccount()
  if (!a) throw new Error('signed out')
  return { Authorization: `Bearer ${a.token}` }
}

export type LoginResult =
  | { ok: true; account: Account; created: boolean }
  | { ok: false; reason: 'not_found' | 'too_short' | 'too_long' | 'rate_limited' | 'offline' | 'not_configured' | 'server'; message: string }

const codePoints = (s: string) => [...s].length

/** Signs in (or creates the account with `create`); keeps the account only when it worked. */
export async function login(password: string, create: boolean, fetchFn: typeof fetch = (...a) => fetch(...a)): Promise<LoginResult> {
  const pw = password.normalize('NFC').trim()
  if (codePoints(pw) < PASSWORD_MIN) return { ok: false, reason: 'too_short', message: `Mật khẩu cần ít nhất ${PASSWORD_MIN} ký tự.` }
  if (codePoints(pw) > PASSWORD_MAX) return { ok: false, reason: 'too_long', message: `Mật khẩu tối đa ${PASSWORD_MAX} ký tự.` }
  let res: Response
  try {
    res = await fetchFn(API.account, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: pw, create } satisfies AccountRequest),
      credentials: 'same-origin',
      cache: 'no-store',
    })
  } catch {
    return { ok: false, reason: 'offline', message: 'Không kết nối được máy chủ. Cần mạng để đăng nhập.' }
  }
  const body = (await res.json().catch(() => null)) as (AccountResponse & Partial<ApiError>) | null
  if (res.ok && body && typeof body.token === 'string') {
    const account = { token: body.token, legacy: body.legacy === true }
    setAccount(account)
    return { ok: true, account, created: body.created === true }
  }
  if (res.status === 404) return { ok: false, reason: 'not_found', message: 'Chưa có tài khoản với mật khẩu này.' }
  if (res.status === 429) return { ok: false, reason: 'rate_limited', message: 'Thử quá nhiều lần. Hãy đợi một phút rồi thử lại.' }
  if (res.status === 503) return { ok: false, reason: 'not_configured', message: 'Máy chủ chưa được cấu hình. Hãy báo chủ app.' }
  return { ok: false, reason: 'server', message: 'Máy chủ đang lỗi. Hãy thử lại sau.' }
}

/** How the app starts again after signing in or out, on its first screen (tests replace it). */
export const page = {
  reload: (): void => {
    history.replaceState(null, '', location.pathname + location.search)
    location.reload()
  },
}

/**
 * Signs this device out and starts the app again on the sign-in screen (reloading drops everything held in
 * memory: Trợ lý, sync, undo). The account's local database stays, so signing in again is quick.
 */
export function signOut(): void {
  clearAccount()
  page.reload()
}
