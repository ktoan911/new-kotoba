import Dexie, { type EntityTable, type Transaction } from 'dexie'
import { isValidRow } from '../db/backup'
import type { KotobaDB } from '../db/db'
import { SYNCED_META_KEYS } from '../db/prefs'
import { sanitizeSettings } from '../db/settings'

/**
 * Sync between devices (last write wins). Every change to a synced table is noted, with the time it was made,
 * in a separate small database (`state`), so the main database and its backups stay as they are. A sync
 * pushes the changes not sent yet, then pulls what the server took after this device's cursor, keeping a
 * pulled record only when it is newer than the one here. Deleting leaves a mark ("deleted"), so a delete
 * travels like any other change. The learner's own `meta` values (settings, Tra từ history…: SYNCED_META_KEYS)
 * travel as the `prefs` table, one record per key; device-only `meta` values stay here.
 */

/** The tables of records (each has an `id`). */
export const RECORD_TABLES = ['decks', 'notes', 'cards', 'reviewLogs'] as const
type RecordTable = (typeof RECORD_TABLES)[number]
/** Everything synced: the record tables, then `prefs` (meta values `{ id: key, value }`). */
export const SYNCED = [...RECORD_TABLES, 'prefs'] as const
export type SyncedTable = (typeof SYNCED)[number]

export interface PushRow {
  tbl: SyncedTable
  id: string
  /** the record, or null once deleted */
  data: object | null
  mod: number
  deleted: boolean
}

export interface RemoteRow extends Omit<PushRow, 'data'> {
  /** as the server holds it: null once deleted, undefined when its JSON did not parse */
  data: unknown
  seq: number
}

/** A record the server would not take because it is too large on its own (an old note with a big image). */
export interface PushKey {
  tbl: SyncedTable
  id: string
}

export interface PushResult {
  /** rows of the push the server refused as too large; the rest were taken */
  skipped: PushKey[]
}

/** The server side, as the engine needs it; `accountRemote` is the real one. */
export interface Remote {
  init(): Promise<void>
  /** Each row replaces the server's copy only when its `mod` is newer. */
  push(rows: PushRow[]): Promise<PushResult | void>
  /** Rows the server took after `seq` `after`, in order. */
  pull(after: number, limit: number): Promise<RemoteRow[]>
}

interface StateRow {
  /** `${tbl}:${id}` */
  k: string
  tbl: SyncedTable
  id: string
  mod: number
  /**
   * 1 while the change is not on the server yet; 2 when the server refused it as too large: it stays on
   * this device and is not sent again until it changes (then it is 1 again)
   */
  dirty: 0 | 1 | 2
  deleted: 0 | 1
}

/** `cursor`: the last `seq` pulled; the app's sync also keeps `remote` (whose records) and `lastAt` here. */
interface CursorRow {
  key: string
  value: number | string
}

export class SyncStateDb extends Dexie {
  state!: EntityTable<StateRow, 'k'>
  meta!: EntityTable<CursorRow, 'key'>

  constructor(name: string) {
    super(name)
    this.version(1).stores({ state: 'k, dirty', meta: 'key' })
  }
}

export interface SyncResult {
  pushed: number
  pulled: number
  /** records the server refused as too large in this sync (set only when there were any) */
  tooLarge?: number
}

const PUSH_CHUNK = 200
export const PULL_PAGE = 500
const key = (tbl: string, id: string) => `${tbl}:${id}`
const order = (t: SyncedTable) => SYNCED.indexOf(t)

const isSyncedMeta = (k: unknown) => typeof k === 'string' && SYNCED_META_KEYS.includes(k)

/** A pulled `prefs` record this app can keep: one of its keys, with a value (settings: an object). */
function validPref(id: string, data: unknown): data is { id: string; value: unknown } {
  if (!isSyncedMeta(id) || typeof data !== 'object' || data === null) return false
  const d = data as { id?: unknown; value?: unknown }
  if (d.id !== id || !('value' in d)) return false
  return id !== 'settings' || (typeof d.value === 'object' && d.value !== null)
}

/** When a record last changed, as far as it says; 0 when it does not. */
function recordTime(tbl: RecordTable, r: Record<string, unknown>): number {
  const t =
    tbl === 'notes' ? r.updatedAt : tbl === 'cards' ? (r.fsrs as { last_review?: unknown } | undefined)?.last_review : tbl === 'reviewLogs' ? r.reviewedAt : r.createdAt
  return typeof t === 'number' && Number.isFinite(t) ? t : 0
}

type Op = { tbl: SyncedTable; id: string; deleted: boolean }

export class SyncEngine {
  private enabled = false
  private lastMod = 0
  /** transactions that apply pulled records: not changes made here */
  private readonly own = new WeakSet<Transaction>()
  private readonly pending = new WeakMap<Transaction, Map<string, Op>>()
  private readonly unhook: (() => void)[] = []
  /**
   * Committed local changes, by key, with a number that grows with each commit. A pull compares it with the
   * number it saw before it decided what to keep, so a change committed in between is never overwritten.
   */
  private commits = 0
  private readonly committed = new Map<string, number>()
  private running: Promise<SyncResult> | undefined
  /** called after a local change is noted (to schedule a sync) */
  onChange: () => void = () => {}

  constructor(
    readonly db: KotobaDB,
    readonly state: SyncStateDb,
    private readonly clock: () => number = Date.now,
  ) {}

  get isEnabled(): boolean {
    return this.enabled
  }

  /** Start noting changes (a sync is set up on this device). */
  enable(): void {
    if (this.enabled) return
    this.enabled = true
    this.hookPrefs()
    for (const tbl of RECORD_TABLES) {
      const table = this.db.table(tbl)
      const creating = (primKey: unknown, obj: { id: string }, tx: Transaction) => {
        this.note(tx, tbl, String(primKey ?? obj.id), false)
      }
      const updating = (_mods: object, primKey: unknown, _obj: unknown, tx: Transaction) => {
        this.note(tx, tbl, String(primKey), false)
      }
      const deleting = (primKey: unknown, _obj: unknown, tx: Transaction) => {
        this.note(tx, tbl, String(primKey), true)
      }
      table.hook('creating', creating)
      table.hook('updating', updating)
      table.hook('deleting', deleting)
      this.unhook.push(() => {
        table.hook('creating').unsubscribe(creating)
        table.hook('updating').unsubscribe(updating)
        table.hook('deleting').unsubscribe(deleting)
      })
    }
  }

  /** The synced `meta` keys: a change to one is a change to its `prefs` record. */
  private hookPrefs(): void {
    const meta = this.db.meta
    const creating = (primKey: unknown, obj: { key: string }, tx: Transaction) => {
      const k = primKey ?? obj.key
      if (isSyncedMeta(k)) this.note(tx, 'prefs', String(k), false)
    }
    const updating = (_mods: object, primKey: unknown, _obj: unknown, tx: Transaction) => {
      if (isSyncedMeta(primKey)) this.note(tx, 'prefs', String(primKey), false)
    }
    const deleting = (primKey: unknown, _obj: unknown, tx: Transaction) => {
      if (isSyncedMeta(primKey)) this.note(tx, 'prefs', String(primKey), true)
    }
    meta.hook('creating', creating)
    meta.hook('updating', updating)
    meta.hook('deleting', deleting)
    this.unhook.push(() => {
      meta.hook('creating').unsubscribe(creating)
      meta.hook('updating').unsubscribe(updating)
      meta.hook('deleting').unsubscribe(deleting)
    })
  }

  /**
   * Synced `meta` values here that were never noted (kept before they synced, or written before the hooks)
   * go up too, dated 0: a copy on the server, even an old one, wins over them.
   */
  private async adoptPrefs(): Promise<void> {
    const rows = (await this.db.meta.bulkGet([...SYNCED_META_KEYS])).filter((r) => r !== undefined)
    if (rows.length === 0) return
    const known = await this.state.state.bulkGet(rows.map((r) => key('prefs', r.key)))
    const fresh = rows.filter((_, i) => known[i] === undefined)
    if (fresh.length === 0) return
    await this.state.state.bulkAdd(
      fresh.map((r) => ({ k: key('prefs', r.key), tbl: 'prefs' as const, id: r.key, mod: 0, dirty: 1 as const, deleted: 0 as const })),
    ).catch(() => {})
  }

  disable(): void {
    this.enabled = false
    for (const off of this.unhook.splice(0)) off()
  }

  /** Increasing on this device, so two changes in the same millisecond still order. */
  private nextMod(): number {
    this.lastMod = Math.max(this.clock(), this.lastMod + 1)
    return this.lastMod
  }

  private note(tx: Transaction, tbl: SyncedTable, id: string, deleted: boolean): void {
    let root = tx
    while (root.parent) root = root.parent
    if (this.own.has(root)) return
    let ops = this.pending.get(root)
    if (!ops) {
      const fresh = new Map<string, Op>()
      ops = fresh
      this.pending.set(root, fresh)
      // Written once the change is committed; a rolled-back transaction changed nothing.
      root.on('complete', () => {
        const ops = [...fresh.values()]
        const n = ++this.commits
        for (const o of ops) this.committed.set(key(o.tbl, o.id), n)
        void this.record(ops)
      })
    }
    ops.set(key(tbl, id), { tbl, id, deleted })
  }

  private async record(ops: Op[], attempt = 1): Promise<void> {
    const mod = this.nextMod()
    try {
      await this.state.state.bulkPut(
        ops.map((o) => ({ k: key(o.tbl, o.id), tbl: o.tbl, id: o.id, mod, dirty: 1, deleted: o.deleted ? 1 : 0 })),
      )
    } catch (e) {
      // Not noted, the change would never be sent: try again shortly, then say so.
      if (attempt < 3) setTimeout(() => void this.record(ops, attempt + 1), 500 * attempt)
      else console.warn('Kotoba: không ghi nhận được thay đổi để đồng bộ', e)
      return
    }
    this.onChange()
  }

  /**
   * A new connection: forget what was synced before, and count every record here as a change to send, dated
   * by when it last changed as far as the record tells (a note's edit, a card's last review), so the newer
   * copy wins against the server's and records only one side has go to the other.
   */
  async reset(): Promise<void> {
    await this.state.transaction('rw', this.state.state, this.state.meta, async () => {
      await this.state.state.clear()
      await this.state.meta.clear()
    })
    await this.adoptPrefs()
    for (const tbl of RECORD_TABLES) {
      const records = (await this.db.table(tbl).toArray()) as Record<string, unknown>[]
      await this.state.state.bulkPut(
        records.map((r) => {
          const id = String(r.id)
          return { k: key(tbl, id), tbl, id, mod: recordTime(tbl, r), dirty: 1 as const, deleted: 0 as const }
        }),
      )
    }
  }

  /** One sync at a time: a call during a sync waits for it, then syncs again. */
  sync(remote: Remote): Promise<SyncResult> {
    const prev = this.running
    const run = (async () => {
      if (prev) await prev.catch(() => {})
      return this.syncOnce(remote)
    })()
    this.running = run
    void run.finally(() => {
      if (this.running === run) this.running = undefined
    }).catch(() => {})
    return run
  }

  /**
   * Push, then pull. A push the server refuses (the account's row cap, a server error) does not stop the pull:
   * this device still gets the other devices' changes, and the push error is reported after it.
   */
  private async syncOnce(remote: Remote): Promise<SyncResult> {
    await remote.init()
    let sent: { pushed: number; tooLarge: number }
    try {
      sent = await this.push(remote)
    } catch (pushError) {
      await this.pull(remote).catch(() => {})
      throw pushError
    }
    const pulled = await this.pull(remote)
    const { pushed, tooLarge } = sent
    return tooLarge > 0 ? { pushed, pulled, tooLarge } : { pushed, pulled }
  }

  /** Records here the server refused as too large (they stay on this device only). */
  tooLargeCount(): Promise<number> {
    return this.state.state.where('dirty').equals(2).count()
  }

  private async push(remote: Remote): Promise<{ pushed: number; tooLarge: number }> {
    await this.adoptPrefs()
    const dirty = (await this.state.state.where('dirty').equals(1).toArray()).sort(
      (a, b) => order(a.tbl) - order(b.tbl) || a.mod - b.mod,
    )
    let tooLarge = 0
    for (let i = 0; i < dirty.length; i += PUSH_CHUNK) {
      const chunk = dirty.slice(i, i + PUSH_CHUNK)
      const rows: PushRow[] = []
      for (const tbl of SYNCED) {
        const part = chunk.filter((s) => s.tbl === tbl)
        if (part.length === 0) continue
        const records: (object | undefined)[] =
          tbl === 'prefs'
            ? (await this.db.meta.bulkGet(part.map((s) => s.id))).map((m) => (m ? { id: m.key, value: m.value } : undefined))
            : ((await this.db.table(tbl).bulkGet(part.map((s) => s.id))) as (object | undefined)[])
        part.forEach((s, j) => {
          const data = s.deleted ? undefined : records[j]
          rows.push({ tbl, id: s.id, data: data ?? null, mod: s.mod, deleted: data === undefined })
        })
      }
      const result = await remote.push(rows)
      // Refused as too large: not sent again (so they cannot hold up the rest), until they change.
      const refused = new Set((Array.isArray(result?.skipped) ? result.skipped : []).map((r) => key(r.tbl, r.id)))
      // Sent: no longer dirty, unless it changed again meanwhile.
      await this.state.transaction('rw', this.state.state, async () => {
        const now = await this.state.state.bulkGet(chunk.map((s) => s.k))
        await this.state.state.bulkPut(
          now.flatMap((s, j) => (s && s.mod === chunk[j].mod ? [{ ...s, dirty: refused.has(s.k) ? (2 as const) : (0 as const) }] : [])),
        )
      })
      tooLarge += chunk.filter((s) => refused.has(s.k)).length
    }
    return { pushed: dirty.length - tooLarge, tooLarge }
  }

  private async pull(remote: Remote): Promise<number> {
    let applied = 0
    for (;;) {
      const stored = (await this.state.meta.get('cursor'))?.value
      const cursor = typeof stored === 'number' ? stored : 0
      const rows = await remote.pull(cursor, PULL_PAGE)
      // A page can be short while more remain (the server also caps a page by size): only an empty one ends.
      if (rows.length === 0) break
      const last = rows[rows.length - 1].seq
      applied += await this.apply(rows)
      // A server that does not move forward would loop forever.
      if (!(typeof last === 'number' && last > cursor)) break
      await this.state.meta.put({ key: 'cursor', value: last })
    }
    return applied
  }

  /** Keeps a pulled record only when it is newer than the copy here and has the shape the app reads. */
  private async apply(rows: RemoteRow[]): Promise<number> {
    const seen = this.commits
    const known = await this.state.state.bulkGet(rows.map((r) => key(r.tbl, r.id)))
    const latest = new Map<string, RemoteRow>()
    rows.forEach((r, i) => {
      if (!SYNCED.includes(r.tbl)) return
      const here = known[i]
      if (here && here.mod >= r.mod) return
      if (!r.deleted) {
        const ok = r.tbl === 'prefs' ? validPref(r.id, r.data) : isValidRow(r.tbl, r.data) && (r.data as { id: unknown }).id === r.id
        if (!ok) return
      }
      latest.set(key(r.tbl, r.id), r)
    })
    let take = [...latest.values()]
    if (take.length === 0) return 0
    await this.db.transaction('rw', [...RECORD_TABLES, 'meta'], async (tx) => {
      this.own.add(tx)
      // Changed here since `known` was read (the learner graded meanwhile): the local copy is newer and goes up next.
      take = take.filter((r) => (this.committed.get(key(r.tbl, r.id)) ?? 0) <= seen)
      const prefs = take.filter((r) => r.tbl === 'prefs')
      const gonePrefs = prefs.filter((r) => r.deleted).map((r) => r.id)
      if (gonePrefs.length) await this.db.meta.bulkDelete(gonePrefs)
      const keptPrefs = prefs.filter((r) => !r.deleted).map((r) => {
        const value = (r.data as { value: unknown }).value
        return { key: r.id, value: r.id === 'settings' ? sanitizeSettings(value) : value }
      })
      if (keptPrefs.length) await this.db.meta.bulkPut(keptPrefs)
      for (const tbl of RECORD_TABLES) {
        const mine = take.filter((r) => r.tbl === tbl)
        const gone = mine.filter((r) => r.deleted).map((r) => r.id)
        const kept = mine.filter((r) => !r.deleted).map((r) => r.data as object)
        if (gone.length) await this.db.table(tbl).bulkDelete(gone)
        if (kept.length) await this.db.table(tbl).bulkPut(kept)
      }
    })
    await this.state.transaction('rw', this.state.state, async () => {
      const now = await this.state.state.bulkGet(take.map((r) => key(r.tbl, r.id)))
      await this.state.state.bulkPut(
        take.flatMap((r, i) =>
          now[i] && now[i].mod >= r.mod
            ? []
            : [{ k: key(r.tbl, r.id), tbl: r.tbl, id: r.id, mod: r.mod, dirty: 0 as const, deleted: r.deleted ? (1 as const) : (0 as const) }],
        ),
      )
    })
    return take.length
  }
}
