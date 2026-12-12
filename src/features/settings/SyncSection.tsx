import { useState, type FormEvent } from 'react'
import { formatDateTime } from '../../lib/format'
import { connect, disconnect, syncNow, useSyncStatus } from '../../sync/sync'
import Button from '../../ui/Button'
import Icon from '../../ui/icons'

/**
 * Đồng bộ: connect this device to the user's own Turso database (URL and token pasted on each device),
 * then sync on its own; shows when it last synced and any error.
 */
export default function SyncSection() {
  const status = useSyncStatus()
  const [url, setUrl] = useState('')
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(undefined)
    try {
      await connect({ url, token })
      setUrl('')
      setToken('')
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  if (status.host) {
    return (
      <>
        <p className="settings-status">
          Đã kết nối với <span className="sync-host">{status.host}</span>.
        </p>
        <p className="settings-status" role="status">
          {status.syncing
            ? 'Đang đồng bộ…'
            : status.lastAt
              ? `Lần đồng bộ gần nhất: ${formatDateTime(status.lastAt)}`
              : 'Chưa đồng bộ'}
        </p>
        {status.error && !status.syncing && (
          <p className="form-error" role="alert">
            {status.error}
          </p>
        )}
        <p className="field-hint">
          App tự đồng bộ khi mở, khi quay lại app và vài giây sau mỗi thay đổi. Xóa hay khôi phục dữ liệu trên
          một máy cũng áp dụng cho các máy kia.
        </p>
        <div className="settings-actions">
          <Button variant="primary" onClick={() => void syncNow()} disabled={status.syncing}>
            <Icon name="sync" />
            Đồng bộ ngay
          </Button>
          <Button onClick={() => void disconnect()}>Ngắt kết nối</Button>
        </div>
      </>
    )
  }

  return (
    <form className="sync-form" onSubmit={submit}>
      <p className="field-hint">
        Để máy tính và điện thoại có cùng thẻ và tiến độ học, hãy tạo một cơ sở dữ liệu Turso miễn phí của riêng
        bạn (turso.tech), rồi dán URL và token của nó vào đây trên mỗi máy.
      </p>
      <div className="field">
        <label className="field-label" htmlFor="sync-url">
          URL cơ sở dữ liệu
        </label>
        <input
          id="sync-url"
          className="input"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          placeholder="libsql://kotoba-ten-ban.turso.io"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          required
        />
      </div>
      <div className="field">
        <label className="field-label" htmlFor="sync-token">
          Token
        </label>
        <input
          id="sync-token"
          className="input"
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={token}
          onChange={(e) => setToken(e.target.value)}
          aria-describedby="sync-token-hint"
          required
        />
        <p className="field-hint" id="sync-token-hint">
          Token chỉ lưu trên máy này. Ai dùng được máy này cũng đọc được nó.
        </p>
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="settings-actions">
        <Button variant="primary" type="submit" disabled={busy}>
          <Icon name="sync" />
          {busy ? 'Đang kết nối…' : 'Kết nối và đồng bộ'}
        </Button>
      </div>
    </form>
  )
}
