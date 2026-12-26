import { useEffect, useState } from 'react'
import { authHeader } from '../../account/account'
import { API, type AgentKeyRequest, type AgentKeyResponse } from '../../account/protocol'
import { formatDateTime } from '../../lib/format'
import Button from '../../ui/Button'

async function call(op: AgentKeyRequest['op']): Promise<AgentKeyResponse> {
  const res = await fetch(API.agentKey, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: JSON.stringify({ op } satisfies AgentKeyRequest),
    credentials: 'same-origin',
    cache: 'no-store',
  })
  if (!res.ok) throw new Error(String(res.status))
  return (await res.json()) as AgentKeyResponse
}

/**
 * Kết nối app quản lý: makes the key the owner pastes into the app hub, so its assistant can read this
 * account and add words (`/api/agent`). The key is shown once; making another one stops the old.
 */
export default function HubKeySection() {
  const [createdAt, setCreatedAt] = useState<number | null>()
  const [key, setKey] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string>()

  useEffect(() => {
    let live = true
    call('status').then(
      (r) => live && setCreatedAt(r.createdAt),
      () => undefined, // offline: the buttons still say so when pressed
    )
    return () => {
      live = false
    }
  }, [])

  const run = async (op: 'create' | 'revoke') => {
    setBusy(true)
    setError(undefined)
    setCopied(false)
    try {
      const r = await call(op)
      setCreatedAt(r.createdAt)
      setKey(r.key)
    } catch {
      setError('Không làm được. Hãy kiểm tra mạng rồi thử lại.')
    } finally {
      setBusy(false)
    }
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(key!)
      setCopied(true)
    } catch {
      setError('Không sao chép được. Hãy chọn khóa rồi sao chép bằng tay.')
    }
  }

  return (
    <>
      <p className="field-hint">
        Khóa này cho trợ lý trong app quản lý xem tiến độ, tìm từ, thêm và sửa từ của tài khoản này. Trợ lý không xóa
        từ và không chấm điểm ôn.
      </p>
      {createdAt != null && !key && <p className="settings-status">Đang có khóa, tạo lúc {formatDateTime(createdAt)}</p>}
      {key && (
        <p className="settings-status" role="status">
          Sao chép ngay, khóa chỉ hiện một lần: <code style={{ overflowWrap: 'anywhere', userSelect: 'all' }}>{key}</code>
        </p>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="settings-actions">
        {key && (
          <Button variant="primary" onClick={() => void copy()}>
            {copied ? 'Đã sao chép' : 'Sao chép khóa'}
          </Button>
        )}
        <Button onClick={() => void run('create')} disabled={busy}>
          {createdAt != null ? 'Tạo khóa mới (khóa cũ ngừng dùng)' : 'Tạo khóa'}
        </Button>
        {createdAt != null && (
          <Button onClick={() => void run('revoke')} disabled={busy}>
            Thu hồi khóa
          </Button>
        )}
      </div>
    </>
  )
}
