import { API, type AccountRequest, type SyncRequest } from '../account/protocol'
import type { RemoteRow } from './engine'

/**
 * Tests only: the app's server (`/api/account`, `/api/sync`) in memory, as a `fetch`. Each password gets a
 * token the first time it is created; records are kept per account, with a `seq` shared by all accounts
 * (as the real server's), and a pushed row replaces the stored one only when its `mod` is newer. Like the
 * real server it can refuse a body over `bodyMax` (413), skip a row whose JSON is over `rowMax` (listed in
 * the push answer's `skipped`), and end a pull page once its rows pass `pageBytes`.
 */
export function fakeAccountServer(opts: { legacyPassword?: string; bodyMax?: number; rowMax?: number; pageBytes?: number } = {}) {
  const accounts = new Map<string, string>() // password → token
  const records = new Map<string, Map<string, RemoteRow & { json: string | null }>>() // token → `${tbl}:${id}` → row
  const calls: { url: string; body: unknown; auth: string | null }[] = []
  let seq = 0
  let offline = false

  function make(password: string): string {
    const token = `acct${String(accounts.size + 1).padStart(4, '0')}`.padEnd(24, 'x')
    accounts.set(password, token)
    records.set(token, new Map())
    return token
  }

  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
  const error = (status: number, code: string) => json(status, { error: { code, message: code } })

  const fetchFn = (async (input: RequestInfo | URL, init?: RequestInit) => {
    if (offline) throw new TypeError('Failed to fetch')
    const url = String(input)
    const headers = new Headers(init?.headers)
    const raw = String(init?.body ?? 'null')
    const body = JSON.parse(raw) as unknown
    const auth = headers.get('Authorization')
    calls.push({ url, body, auth })

    if (url === API.account) {
      const { password, create } = body as AccountRequest
      let token = accounts.get(password)
      let created = false
      if (!token) {
        if (!create) return error(404, 'not_found')
        token = make(password)
        created = true
      }
      return json(200, { token, created, legacy: password === opts.legacyPassword })
    }

    if (url === API.sync) {
      const token = auth?.replace(/^Bearer /, '') ?? ''
      const mine = records.get(token)
      if (!mine) return error(401, 'unauthorized')
      const req = body as SyncRequest
      if (req.op === 'init') return json(200, { ok: true })
      if (req.op === 'push') {
        if (opts.bodyMax !== undefined && new TextEncoder().encode(raw).length > opts.bodyMax) return error(413, 'too_large')
        const skipped: { tbl: string; id: string }[] = []
        for (const r of req.rows) {
          if (opts.rowMax !== undefined && JSON.stringify(r.data).length > opts.rowMax) {
            skipped.push({ tbl: r.tbl, id: r.id })
            continue
          }
          const k = `${r.tbl}:${r.id}`
          const had = mine.get(k)
          if (had && had.mod >= r.mod) continue
          mine.set(k, { tbl: r.tbl, id: r.id, data: null, json: r.data === null ? null : JSON.stringify(r.data), mod: r.mod, deleted: r.deleted, seq: ++seq })
        }
        return json(200, skipped.length ? { ok: true, skipped } : { ok: true })
      }
      const page = [...mine.values()]
        .filter((r) => r.seq > req.after)
        .sort((a, b) => a.seq - b.seq)
        .slice(0, req.limit)
      // At least one row per page; the rest only while the page stays within `pageBytes` (sizes only grow).
      let size = 0
      const capped = page.filter((r, i) => {
        size += (r.json ?? 'null').length
        return i === 0 || opts.pageBytes === undefined || size <= opts.pageBytes
      })
      const rows = capped.map(({ json: j, ...r }) => ({ ...r, data: j === null ? null : (JSON.parse(j) as unknown) }))
      return json(200, { rows })
    }

    return error(404, 'not_found')
  }) as typeof fetch

  return {
    fetch: fetchFn,
    calls,
    /** the token of an account, by its password */
    tokenOf: (password: string) => accounts.get(password),
    /** the records an account has, as `tbl` names in `seq` order */
    tablesOf: (token: string) => [...(records.get(token)?.values() ?? [])].sort((a, b) => a.seq - b.seq).map((r) => r.tbl),
    rowsOf: (token: string) => [...(records.get(token)?.values() ?? [])],
    /** the server forgets an account: its token is refused from now on */
    forget: (token: string) => records.delete(token),
    /** makes an account the way /api/account would, without a request */
    create: make,
    setOffline: (v: boolean) => {
      offline = v
    },
  }
}
