import { authHeader, signOut } from '../account/account'
import { API, BODY_MAX, type SyncRequest } from '../account/protocol'
import type { PushRow, Remote, RemoteRow } from './engine'
import { SyncError } from './turso'

/**
 * The signed-in account's records on the app's server (`POST /api/sync`, spec 2026-12-15 accounts §5.2):
 * the `Remote` the sync engine pushes to and pulls from. A 401 means the account is gone or the token is
 * wrong: the device signs out and shows the sign-in screen.
 */

/** Below the server's body limit, with room for the JSON around the rows. */
const PUSH_BYTES = Math.floor(BODY_MAX.sync * 0.9)
const bytes = (s: string) => new TextEncoder().encode(s).length

export function accountRemote(fetchFn: typeof fetch = (...a) => fetch(...a)): Remote {
  async function call(req: SyncRequest): Promise<unknown> {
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
    if (res.status === 413) throw new SyncError('Dữ liệu gửi lên quá lớn. Hãy thử lại sau.')
    if (res.status === 429) throw new SyncError('Máy chủ đang bận. Hãy thử lại sau ít phút.')
    if (res.status === 503) throw new SyncError('Máy chủ chưa được cấu hình. Hãy báo chủ app.')
    if (!res.ok) throw new SyncError(`Máy chủ trả lỗi ${res.status}. Hãy thử lại sau.`)
    try {
      return await res.json()
    } catch {
      throw new SyncError('Máy chủ trả dữ liệu không đọc được. Hãy thử lại sau.')
    }
  }

  async function push(rows: PushRow[]): Promise<void> {
    if (rows.length === 0) return
    // One request stays under the server's body limit: a chunk too big is sent in halves.
    if (rows.length > 1 && bytes(JSON.stringify({ op: 'push', rows })) > PUSH_BYTES) {
      const half = Math.ceil(rows.length / 2)
      await push(rows.slice(0, half))
      await push(rows.slice(half))
      return
    }
    await call({ op: 'push', rows })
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
