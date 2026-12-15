import { useState } from 'react'
import { signOut, useAccount } from '../../account/account'
import { formatDateTime } from '../../lib/format'
import { pendingChanges, syncNow, useSyncStatus } from '../../sync/sync'
import Button from '../../ui/Button'
import Dialog from '../../ui/Dialog'
import Icon from '../../ui/icons'

/**
 * Tài khoản (spec 2026-12-15 accounts §5.2): who is signed in, the sync with the account (last time,
 * error, Đồng bộ ngay), and Đăng xuất. Signing out keeps this account's data on the device, so signing in
 * again is quick; changes not synced yet go up the next time this account signs in here.
 */
export default function AccountSection() {
  const account = useAccount()
  const status = useSyncStatus()
  const [asking, setAsking] = useState(false)
  /** changes the server does not have yet, counted when the dialog opens */
  const [pending, setPending] = useState(0)
  const [busy, setBusy] = useState(false)

  const ask = async () => {
    setPending(await pendingChanges())
    setAsking(true)
  }

  const confirm = async () => {
    setBusy(true)
    // Last chance to send what changed here; offline, it waits on this device for the next sign-in.
    if (navigator.onLine !== false && (await pendingChanges()) > 0) await syncNow()
    signOut()
  }

  return (
    <>
      <p className="settings-status">{account?.legacy ? 'Đã đăng nhập · Tài khoản chính' : 'Đã đăng nhập'}</p>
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
      {status.note && <p className="field-hint">{status.note}</p>}
      <p className="field-hint">
        Tập, thẻ và tiến độ học được đồng bộ với tài khoản: đăng nhập cùng mật khẩu trên máy khác là thấy. App tự
        đồng bộ khi mở, khi quay lại app và vài giây sau mỗi thay đổi. Cài đặt vẫn riêng từng máy.
      </p>
      <div className="settings-actions">
        <Button variant="primary" onClick={() => void syncNow()} disabled={status.syncing}>
          <Icon name="sync" />
          Đồng bộ ngay
        </Button>
        <Button onClick={() => void ask()}>Đăng xuất</Button>
      </div>
      <Dialog
        open={asking}
        title="Đăng xuất?"
        onClose={busy ? () => {} : () => setAsking(false)}
        actions={
          <>
            <Button onClick={() => setAsking(false)} disabled={busy}>
              Hủy
            </Button>
            <Button variant="primary" onClick={() => void confirm()} disabled={busy}>
              {busy ? 'Đang đăng xuất…' : 'Đăng xuất'}
            </Button>
          </>
        }
      >
        <p>
          Dữ liệu của tài khoản này vẫn nằm trên máy, để lần sau đăng nhập lại nhanh. Máy dùng chung thì nên đăng
          xuất khi học xong.
        </p>
        {pending > 0 && (
          <p>
            Còn <strong>{pending}</strong> thay đổi chưa đồng bộ. App sẽ thử gửi trước khi đăng xuất; nếu đang mất
            mạng, chúng chỉ nằm trên máy này (chưa có trên máy chủ) cho đến khi bạn đăng nhập lại ở đây.
          </p>
        )}
      </Dialog>
    </>
  )
}
