import { useSyncExternalStore } from 'react'
import { getDb, type KotobaDB } from '../db/db'
import { SyncEngine, SyncStateDb } from './engine'
import { httpUrl, SyncError, tursoRemote, type TursoConfig } from './turso'

/**
 * The app's sync: the Turso URL and token this device was given (kept in this browser only, never in the
 * code), when to sync (on opening, on coming back to the app or online, a moment after each change, and
 * every few minutes), and the status the Đồng bộ section shows.
 */

const CONFIG_KEY = 'kotoba.sync'
const LAST_KEY = 'kotoba.sync.lastAt'
const AFTER_CHANGE_MS = 2000
const EVERY_MS = 5 * 60_000

export interface SyncStatus {
  /** the database host, when this device is connected */
  host?: string
  syncing: boolean
  lastAt?: number
  error?: string
}

let engine: SyncEngine | undefined
let fetchFn: typeof fetch = (...a) => fetch(...a)
let timer: ReturnType<typeof setTimeout> | undefined
const listeners = new Set<() => void>()

function readConfig(): TursoConfig | null {
  try {
    const raw = JSON.parse(localStorage.getItem(CONFIG_KEY) ?? 'null') as Partial<TursoConfig> | null
    return typeof raw?.url === 'string' && typeof raw.token === 'string' ? { url: raw.url, token: raw.token } : null
  } catch {
    return null
  }
}

function hostOf(cfg: TursoConfig | null): string | undefined {
  if (!cfg) return undefined
  try {
    return new URL(httpUrl(cfg.url)).hostname
  } catch {
    return undefined
  }
}

function readLast(): number | undefined {
  const n = Number(localStorage.getItem(LAST_KEY))
  return Number.isFinite(n) && n > 0 ? n : undefined
}

let status: SyncStatus = { syncing: false }

function setStatus(next: Partial<SyncStatus>): void {
  status = { ...status, ...next }
  for (const l of listeners) l()
}

function engineFor(db: KotobaDB): SyncEngine {
  if (engine?.db === db) return engine
  engine?.disable()
  const e = new SyncEngine(db, new SyncStateDb(`${db.name}-sync`))
  e.onChange = () => {
    clearTimeout(timer)
    timer = setTimeout(() => void syncNow(), AFTER_CHANGE_MS)
  }
  engine = e
  return e
}

/** Syncs if this device is connected; never throws (a failure shows in the status and retries later). */
/** Whether this device has a Turso database to sync with. */
export function syncConnected(): boolean {
  return readConfig() !== null
}

export async function syncNow(): Promise<void> {
  const cfg = readConfig()
  if (!cfg) return
  const e = engineFor(getDb())
  e.enable()
  setStatus({ syncing: true })
  try {
    await e.sync(tursoRemote(cfg, fetchFn))
    const now = Date.now()
    localStorage.setItem(LAST_KEY, String(now))
    setStatus({ syncing: false, lastAt: now, error: undefined })
  } catch (err) {
    setStatus({ syncing: false, error: err instanceof SyncError ? err.message : 'Không đồng bộ được. Hãy thử lại.' })
  }
}

/**
 * Connects this device: checks the URL and token by syncing once (every record here is merged with the
 * server's), and keeps them only when that worked. Throws the reason in Vietnamese.
 */
export async function connect(cfg: TursoConfig): Promise<void> {
  const clean = { url: cfg.url.trim(), token: cfg.token.trim() }
  if (!clean.token) throw new SyncError('Hãy dán token.')
  httpUrl(clean.url)
  const e = engineFor(getDb())
  e.enable()
  await e.reset()
  setStatus({ syncing: true })
  try {
    await e.sync(tursoRemote(clean, fetchFn))
  } catch (err) {
    e.disable()
    await e.state.state.clear()
    setStatus({ syncing: false })
    throw err instanceof SyncError ? err : new SyncError('Không kết nối được. Hãy thử lại.')
  }
  const now = Date.now()
  localStorage.setItem(CONFIG_KEY, JSON.stringify(clean))
  localStorage.setItem(LAST_KEY, String(now))
  setStatus({ host: hostOf(clean), syncing: false, lastAt: now, error: undefined })
}

/** This device stops syncing; its data stays. Connecting again merges it with the server's anew. */
export async function disconnect(): Promise<void> {
  localStorage.removeItem(CONFIG_KEY)
  localStorage.removeItem(LAST_KEY)
  clearTimeout(timer)
  if (engine) {
    engine.disable()
    await engine.state.state.clear()
  }
  setStatus({ host: undefined, syncing: false, lastAt: undefined, error: undefined })
}

let started = false

/** Once, at app start: sync now if connected, and again when the app comes back, goes online, or every few minutes. */
export function startSync(): void {
  if (started) return
  started = true
  setStatus({ host: hostOf(readConfig()), lastAt: readLast() })
  void syncNow()
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void syncNow()
  })
  window.addEventListener('online', () => void syncNow())
  setInterval(() => {
    if (document.visibilityState === 'visible') void syncNow()
  }, EVERY_MS)
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(subscribe, () => status)
}

/** Tests: the fetch the Turso client uses, and a fresh module state. */
export function resetSyncForTest(f: typeof fetch): void {
  fetchFn = f
  engine?.disable()
  engine = undefined
  clearTimeout(timer)
  localStorage.removeItem(CONFIG_KEY)
  localStorage.removeItem(LAST_KEY)
  status = { syncing: false }
}
