import { authHeader, getAccount } from '../account/account'
import { PUSH_API, type PushPlan, type PushPrefs, type PushRequest } from '../account/pushProtocol'
import { getDb } from '../db/db'
import { buildPushPlan } from '../db/pushPlan'
import { getSettings } from '../db/settings'

/**
 * Thông báo đẩy on this device: the browser's push subscription, sent to `/api/push` with the reminder
 * settings and a small plan (pushProtocol). The server's tick then reminds the learner even when the app
 * is closed. What this device chose (on, daily, weekly) stays on this device (localStorage).
 */

export const PUSH_PREFS_KEY = 'kotoba.push'
/** The plan is sent again after this long even when nothing changed (the server's copy stays fresh). */
const RESEND_MS = 6 * 3_600_000

export interface DevicePush {
  endpoint: string
  daily: boolean
  weekly: boolean
  /** what was last sent, to skip a send that changes nothing */
  sentHash?: string
  sentAt?: number
}

export type PushSupport = 'ok' | 'unsupported' | 'needs_install'

/** Whether this browser can take push messages (an iPhone only as the installed app). */
export function pushSupport(): PushSupport {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator) || typeof Notification === 'undefined') return 'unsupported'
  if ('PushManager' in window) return 'ok'
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  return ios ? 'needs_install' : 'unsupported'
}

export function readDevicePush(): DevicePush | null {
  try {
    const v = JSON.parse(localStorage.getItem(PUSH_PREFS_KEY) ?? 'null') as DevicePush | null
    return v && typeof v.endpoint === 'string' ? v : null
  } catch {
    return null
  }
}

function writeDevicePush(v: DevicePush | null): void {
  try {
    if (v) localStorage.setItem(PUSH_PREFS_KEY, JSON.stringify(v))
    else localStorage.removeItem(PUSH_PREFS_KEY)
  } catch {
    // private mode: the device forgets, the subscription still works until the browser drops it
  }
  for (const l of listeners) l()
}

const listeners = new Set<() => void>()
export function subscribeDevicePush(on: () => void): () => void {
  listeners.add(on)
  return () => listeners.delete(on)
}

export class PushError extends Error {
  constructor(
    readonly reason: 'signed_out' | 'denied' | 'not_configured' | 'offline' | 'server' | 'unsupported',
    message: string,
  ) {
    super(message)
  }
}

let fetchFn: typeof fetch = (...a) => fetch(...a)
/** Tests replace the network; `undefined` restores `fetch`. */
export function setPushFetch(fn?: typeof fetch): void {
  fetchFn = fn ?? ((...a) => fetch(...a))
}

async function call<T>(req: PushRequest, opts: { auth?: boolean; keepalive?: boolean } = {}): Promise<T> {
  let res: Response
  try {
    res = await fetchFn(PUSH_API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(opts.auth === false ? {} : authHeader()) },
      body: JSON.stringify(req),
      credentials: 'same-origin',
      cache: 'no-store',
      keepalive: opts.keepalive,
    })
  } catch {
    throw new PushError('offline', 'Không kết nối được máy chủ. Hãy kiểm tra mạng.')
  }
  if (res.status === 503) throw new PushError('not_configured', 'Máy chủ chưa cài khóa thông báo đẩy. Hãy báo chủ app.')
  if (res.status === 401) throw new PushError('signed_out', 'Cần đăng nhập để bật thông báo đẩy.')
  if (!res.ok) throw new PushError('server', 'Máy chủ đang lỗi. Hãy thử lại sau.')
  return (await res.json()) as T
}

function b64urlToBytes(text: string): Uint8Array<ArrayBuffer> {
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/')
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4))
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

async function prefsOf(daily: boolean, weekly: boolean): Promise<PushPrefs> {
  const s = await getSettings(getDb())
  return { tz: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC', remind: s.reminderTime, dayStartsAt: s.dayStartsAt, daily, weekly }
}

async function planNow(): Promise<PushPlan | undefined> {
  try {
    return await buildPushPlan(getDb(), Date.now())
  } catch {
    return undefined
  }
}

function subscriptionJson(sub: PushSubscription): { endpoint: string; keys: { p256dh: string; auth: string } } {
  const json = sub.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } }
  if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) throw new PushError('unsupported', 'Trình duyệt không cho đăng ký thông báo đẩy.')
  return { endpoint: json.endpoint, keys: { p256dh: json.keys.p256dh, auth: json.keys.auth } }
}

/** Turns push on for this device: asks permission, subscribes, and sends the settings and plan. */
export async function enablePush(opts: { daily: boolean; weekly: boolean }): Promise<DevicePush> {
  if (pushSupport() !== 'ok') throw new PushError('unsupported', 'Trình duyệt này không nhận được thông báo đẩy.')
  if (!getAccount()) throw new PushError('signed_out', 'Cần đăng nhập để bật thông báo đẩy.')
  const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission().catch(() => 'denied' as const)
  if (permission !== 'granted') throw new PushError('denied', 'Bạn chưa cho phép thông báo. Hãy bật lại trong cài đặt của trình duyệt.')
  const { publicKey } = await call<{ publicKey: string }>({ op: 'key' }, { auth: false })
  const reg = await navigator.serviceWorker.ready
  let sub = await reg.pushManager.getSubscription()
  if (sub) {
    // A subscription made with another key cannot be used: make a new one.
    const key = sub.options?.applicationServerKey
    const same = key && new Uint8Array(key).join() === b64urlToBytes(publicKey).join()
    if (!same) {
      await sub.unsubscribe().catch(() => false)
      sub = null
    }
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64urlToBytes(publicKey) })
  const subscription = subscriptionJson(sub)
  const prefs = await prefsOf(opts.daily, opts.weekly)
  const plan = await planNow()
  await call({ op: 'subscribe', subscription, prefs, plan })
  const device: DevicePush = { endpoint: subscription.endpoint, daily: opts.daily, weekly: opts.weekly, sentHash: JSON.stringify({ prefs, plan }), sentAt: Date.now() }
  writeDevicePush(device)
  return device
}

/** Turns push off for this device. */
export async function disablePush(): Promise<void> {
  const device = readDevicePush()
  writeDevicePush(null)
  try {
    const reg = await navigator.serviceWorker.ready
    await (await reg.pushManager.getSubscription())?.unsubscribe()
  } catch {
    // already gone
  }
  if (device && getAccount()) await call({ op: 'unsubscribe', endpoint: device.endpoint }).catch(() => undefined)
}

/** Changes what this device is reminded of, and sends it. */
export async function setPushKinds(kinds: { daily: boolean; weekly: boolean }): Promise<void> {
  const device = readDevicePush()
  if (!device) return
  writeDevicePush({ ...device, ...kinds, sentHash: undefined })
  await syncPush({ force: true })
}

/** Sends a test notification to this device. */
export async function testPush(): Promise<'sent' | 'gone' | 'failed'> {
  const device = readDevicePush()
  if (!device) throw new PushError('unsupported', 'Thông báo đẩy chưa bật trên máy này.')
  const { outcome } = await call<{ outcome: 'sent' | 'gone' | 'failed' }>({ op: 'test', endpoint: device.endpoint })
  return outcome
}

let running: Promise<void> | undefined

/**
 * Sends this device's settings and today's plan when they changed (or every few hours), so the server
 * reminds with the right counts and stays quiet once today is done. Quiet on failure: it runs again on
 * the next visit. `keepalive` lets the send finish as the app goes to the background.
 */
export function syncPush(opts: { force?: boolean; keepalive?: boolean } = {}): Promise<void> {
  running ??= (async () => {
    const device = readDevicePush()
    if (!device || !getAccount()) return
    const prefs = await prefsOf(device.daily, device.weekly)
    const plan = await planNow()
    const hash = JSON.stringify({ prefs, plan })
    if (!opts.force && hash === device.sentHash && Date.now() - (device.sentAt ?? 0) < RESEND_MS) return
    const res = await call<{ known: boolean }>({ op: 'update', endpoint: device.endpoint, prefs, plan }, { keepalive: opts.keepalive })
    if (!res.known) {
      // The server forgot this device (expired, or signed in to another account here): subscribe again.
      const reg = await navigator.serviceWorker.ready
      const sub = await reg.pushManager.getSubscription()
      if (!sub) {
        writeDevicePush(null)
        return
      }
      await call({ op: 'subscribe', subscription: subscriptionJson(sub), prefs, plan })
    }
    writeDevicePush({ ...device, sentHash: hash, sentAt: Date.now() })
  })()
    .catch(() => undefined)
    .finally(() => {
      running = undefined
    })
  return running
}
