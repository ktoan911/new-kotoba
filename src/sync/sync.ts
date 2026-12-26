import { useSyncExternalStore } from 'react'
import { getAccount, type Account } from '../account/account'
import { getDb, type KotobaDB } from '../db/db'
import { accountRemote } from './accountRemote'
import { RECORD_TABLES, SyncEngine, SyncStateDb } from './engine'
import { SyncError } from './turso'

/**
 * The app's sync (spec 2026-12-15 accounts §5.2): the signed-in account's records on the app's server,
 * when to sync (on opening, on coming back to the app or online, a moment after each change, and every
 * few minutes), and the status the Tài khoản section shows. Nothing syncs while signed out.
 */

/** What this device kept before accounts (a Turso URL and token pasted in Cài đặt): removed when seen. */
const OLD_KEYS = ['kotoba.sync', 'kotoba.sync.lastAt']
const AFTER_CHANGE_MS = 2000
const EVERY_MS = 5 * 60_000

export interface SyncStatus {
  syncing: boolean
  lastAt?: number
  error?: string
  /** not an error: something the sync could not do but the rest went through (records too large to send) */
  note?: string
}

/** What the Tài khoản section says about records the server refused as too large. */
export function tooLargeNote(n: number): string | undefined {
  return n > 0 ? `${n} thẻ quá lớn (có ảnh cũ) không đồng bộ được; chúng vẫn ở trên máy này.` : undefined
}

let engine: SyncEngine | undefined
/** The first-sync check of `engine` for the account `readyFor` (see `prepare`). */
let ready: Promise<void> | undefined
let readyFor: string | undefined
let fetchFn: typeof fetch = (...a) => fetch(...a)
let timer: ReturnType<typeof setTimeout> | undefined
let running = 0
const listeners = new Set<() => void>()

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
  ready = undefined
  return e
}

/** Whose records the sync state of this database follows; kept in the sync state as `remote`. */
export function remoteMarker(a: Account): string {
  return `account:${a.token.slice(0, 16)}`
}

/**
 * The first sync of an account on this device (or the first since this database synced elsewhere, such as
 * the owner's own Turso database before accounts): forget what was synced before and count every record
 * here as a change to send, so the owner's data goes up and a new device pulls everything.
 */
async function prepare(e: SyncEngine, a: Account): Promise<void> {
  const want = remoteMarker(a)
  if ((await e.state.meta.get('remote'))?.value === want) return
  await e.reset()
  await e.state.meta.put({ key: 'remote', value: want })
}

function readyToSync(e: SyncEngine, a: Account): Promise<void> {
  const want = remoteMarker(a)
  if (!ready || readyFor !== want) {
    readyFor = want
    const p = prepare(e, a).catch((err: unknown) => {
      if (ready === p) ready = undefined
      throw err
    })
    ready = p
  }
  return ready
}

/** Syncs if signed in; never throws (a failure shows in the status and retries later). */
export async function syncNow(): Promise<void> {
  const account = getAccount()
  if (!account) return
  const e = engineFor(getDb())
  e.enable()
  running++
  setStatus({ syncing: true })
  try {
    await readyToSync(e, account)
    await e.sync(accountRemote(fetchFn))
    const now = Date.now()
    await e.state.meta.put({ key: 'lastAt', value: now })
    setStatus({ lastAt: now, error: undefined, note: tooLargeNote(await e.tooLargeCount()) })
  } catch (err) {
    setStatus({ error: err instanceof SyncError ? err.message : 'Không đồng bộ được. Hãy thử lại.' })
  } finally {
    running--
    setStatus({ syncing: running > 0 })
  }
}

/** Changes made here that the account's server does not have yet (0 when unknown). */
export async function pendingChanges(): Promise<number> {
  const account = getAccount()
  if (!account) return 0
  try {
    const e = engineFor(getDb())
    // Never synced with this account: every record here is still to send.
    if ((await e.state.meta.get('remote'))?.value !== remoteMarker(account)) {
      const counts = await Promise.all(RECORD_TABLES.map((t) => e.db.table(t).count()))
      return counts.reduce((a, b) => a + b, 0)
    }
    return await e.state.state.where('dirty').equals(1).count()
  } catch {
    return 0
  }
}

function forgetOldConfig(): void {
  try {
    for (const k of OLD_KEYS) localStorage.removeItem(k)
  } catch {
    // nothing stored
  }
}

/**
 * A device with nothing on it that has never synced with this account (a new device, or a new account):
 * the app waits for the first sync before showing the study queue, so the account's decks are there.
 */
export async function awaitsFirstPull(): Promise<boolean> {
  const account = getAccount()
  if (!account || navigator.onLine === false) return false
  try {
    const e = engineFor(getDb())
    if ((await e.state.meta.get('remote'))?.value === remoteMarker(account)) return false
    return (await e.db.decks.count()) === 0
  } catch {
    return false
  }
}

let started = false

/**
 * Once, at app start (signed in): sync now, and again when the app comes back, goes online, or every few
 * minutes. Resolves when the first sync has ended (it never throws).
 */
export function startSync(): Promise<void> {
  if (started || !getAccount()) return Promise.resolve()
  started = true
  forgetOldConfig()
  const e = engineFor(getDb())
  void e.tooLargeCount().then(
    (n) => {
      if (status.note === undefined) setStatus({ note: tooLargeNote(n) })
    },
    () => {},
  )
  void e.state.meta.get('lastAt').then(
    (row) => {
      if (typeof row?.value === 'number' && status.lastAt === undefined) setStatus({ lastAt: row.value })
    },
    () => {},
  )
  const first = syncNow()
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void syncNow()
  })
  window.addEventListener('online', () => void syncNow())
  setInterval(() => {
    if (document.visibilityState === 'visible') void syncNow()
  }, EVERY_MS)
  return first
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function getSyncStatus(): SyncStatus {
  return status
}

export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(subscribe, () => status)
}

/** Tests: the fetch the account remote uses, and a fresh module state. */
export function resetSyncForTest(f: typeof fetch): void {
  fetchFn = f
  engine?.disable()
  engine = undefined
  ready = undefined
  readyFor = undefined
  running = 0
  clearTimeout(timer)
  status = { syncing: false }
}
