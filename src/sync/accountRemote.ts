import { authHeader, signOut } from '../account/account'
import { API, BODY_MAX, type SyncRequest } from '../account/protocol'
import type { PushKey, PushResult, PushRow, Remote, RemoteRow } from './engine'
import { SyncError } from './turso'

/**
 * The signed-in account's records on the app's server (`POST /api/sync`, spec 2026-12-15 accounts §5.2):
 * the `Remote` the sync engine pushes to and pulls from. A 401 means the account is gone or the token is
 * wrong: the device signs out and shows the sign-in screen. A record too large for the server on its own (an
 * old note with a big image) is reported back as skipped rather than failing the push, so it cannot stop
 * the rest from syncing.
 */

/** Below the server's body limit, with room for the JSON around the rows. */
const PUSH_BYTES = Math.floor(BODY_MAX.sync * 0.9)
const bytes = (s: string) => new TextEncoder().encode(s).length

/** The rows of `sent` a push answer names in its optional `skipped` (anything else in it is ignored). */
function skippedOf(body: unknown, sent: PushRow[]): PushKey[] {
  const list = (body as { skipped?: unknown } | null)?.skipped
  if (!Array.isArray(list)) return []
  return sent.filter((r) =>
    list.some((s: unknown) => typeof s === 'object' && s !== null && (s as PushKey).tbl === r.tbl && (s as PushKey).id === r.id),
  ).map(({ tbl, id }) => ({ tbl, id }))
}

export function accountRemote(fetchFn: typeof fetch = (...a) => fetch(...a)): Remote {
  async function call(req: SyncRequest, opts: { tooLarge?: () => void } = {}): Promise<unknown> {
    let auth: { Authorization: string }
    try {
      auth = authHeader()
    } catch {
      throw new SyncError('Chưa đăng nhập.')
    }
    let res: Response
    try {
      res = await fetchFn(API.sync, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...auth },
        body: JSON.stringify(req),
        credentials: 'same-origin',
        cache: 'no-store',
      })
    } catch {
      throw new SyncError('Không kết nối được máy chủ. Hãy kiểm tra mạng.')
    }
    if (res.status === 401) {
      signOut()
      throw new SyncError('Phiên đăng nhập không còn hợp lệ. Hãy đăng nhập lại.')
    }
    if (res.status === 413) {
      const message = ((await res.json().catch(() => null)) as { error?: { message?: string } } | null)?.error?.message ?? ''
      // The account's row cap, not one oversized record: nothing to split; the changes stay on this device.
      const cap = /may keep at most (\d+) rows/i.exec(message)
      if (cap) {
        throw new SyncError(
          `Tài khoản đã đầy dung lượng trên máy chủ (tối đa ${Number(cap[1]).toLocaleString('vi-VN')} bản ghi). ` +
            'Các thay đổi mới vẫn ở trên máy này nhưng chưa đồng bộ.',
        )
      }
      if (opts.tooLarge) {
        opts.tooLarge()
        return null
      }
      throw new SyncError('Dữ liệu gửi lên quá lớn. Hãy thử lại sau.')
    }
    if (res.status === 429) throw new SyncError('Máy chủ đang bận. Hãy thử lại sau ít phút.')
    if (res.status === 503) throw new SyncError('Máy chủ chưa được cấu hình. Hãy báo chủ app.')
    if (!res.ok) throw new SyncError(`Máy chủ trả lỗi ${res.status}. Hãy thử lại sau.`)
    try {
      return await res.json()
    } catch {
      throw new SyncError('Máy chủ trả dữ liệu không đọc được. Hãy thử lại sau.')
    }
  }

  /** Sends `rows`, adding to `skipped` the ones the server will not take because they are too large. */
  async function send(rows: PushRow[], skipped: PushKey[]): Promise<void> {
    if (rows.length === 0) return
    const size = bytes(JSON.stringify({ op: 'push', rows }))
    const halves = async () => {
      const half = Math.ceil(rows.length / 2)
      await send(rows.slice(0, half), skipped)
      await send(rows.slice(half), skipped)
    }
    // One request stays under the server's body limit: a chunk too big is sent in halves.
    if (rows.length > 1 && size > PUSH_BYTES) return halves()
    // One record larger than any request the server takes: no use sending it.
    if (rows.length === 1 && size > BODY_MAX.sync) {
      skipped.push({ tbl: rows[0].tbl, id: rows[0].id })
      return
    }
    let refused = false
    const body = await call({ op: 'push', rows }, {
      tooLarge: () => {
        refused = true
      },
    })
    if (!refused) {
      skipped.push(...skippedOf(body, rows))
      return
    }
    // 413: in halves, down to the one record the server will not take.
    if (rows.length > 1) return halves()
    skipped.push({ tbl: rows[0].tbl, id: rows[0].id })
  }

  async function push(rows: PushRow[]): Promise<PushResult> {
    const skipped: PushKey[] = []
    await send(rows, skipped)
    return { skipped }
  }

  return {
    async init() {
      await call({ op: 'init' })
    },
    push,
    async pull(after: number, limit: number): Promise<RemoteRow[]> {
      const body = (await call({ op: 'pull', after, limit })) as { rows?: unknown } | null
      if (!Array.isArray(body?.rows)) throw new SyncError('Máy chủ trả dữ liệu không đọc được. Hãy thử lại sau.')
      return body.rows as RemoteRow[]
    },
  }
}
