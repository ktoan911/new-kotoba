import { useState, useSyncExternalStore } from 'react'
import { useAccount } from '../../account/account'
import {
  disablePush,
  enablePush,
  PUSH_PREFS_KEY,
  PushError,
  pushSupport,
  readDevicePush,
  setPushKinds,
  subscribeDevicePush,
  testPush,
} from '../../pwa/push'
import Button from '../../ui/Button'
import { toast } from '../../ui/toast-store'

/** Re-render when this device's push choice changes (the stored JSON is the snapshot). */
function snapshot(): string | null {
  try {
    return localStorage.getItem(PUSH_PREFS_KEY)
  } catch {
    return null
  }
}

/** Thông báo đẩy: reminders and the weekly report from the server, also when the app is closed. */
export default function PushSection({ reminderTime }: { reminderTime: string }) {
  const account = useAccount()
  useSyncExternalStore(subscribeDevicePush, snapshot, () => null)
  const device = readDevicePush()
  const support = pushSupport()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()

  const run = async (f: () => Promise<unknown>, done?: string) => {
    setBusy(true)
    setError(undefined)
    try {
      await f()
      if (done) toast.show({ message: done })
    } catch (e) {
      setError(e instanceof PushError ? e.message : 'Không làm được. Hãy thử lại.')
    } finally {
      setBusy(false)
    }
  }

  const test = () =>
    run(async () => {
      const outcome = await testPush()
      if (outcome !== 'sent') throw new PushError('server', 'Không gửi được thông báo thử. Hãy tắt rồi bật lại thông báo đẩy.')
    }, 'Đã gửi thông báo thử: xem trên máy này')

  return (
    <>
      <h3 className="settings-subheading">Thông báo đẩy (cả khi đóng app)</h3>
      <p className="field-hint">
        Máy chủ nhắc học lúc {reminderTime} kèm số thẻ cần ôn và việc của lộ trình hôm nay (không nhắc nếu bạn đã học xong),
        và gửi báo cáo tuần lúc 18:00 Chủ nhật. Thông báo có thể đến trễ vài phút.
      </p>
      {!account ? (
        <p className="settings-status">Cần đăng nhập tài khoản để dùng thông báo đẩy.</p>
      ) : support === 'needs_install' ? (
        <p className="settings-status">
          Trên iPhone/iPad, hãy thêm Kotoba vào Màn hình chính (Safari → Chia sẻ → Thêm vào Màn hình chính), mở app từ biểu
          tượng đó rồi bật ở đây (iOS 16.4 trở lên).
        </p>
      ) : support === 'unsupported' ? (
        <p className="settings-status">Trình duyệt này không hỗ trợ thông báo đẩy.</p>
      ) : device ? (
        <>
          <p className="settings-status">Đã bật thông báo đẩy trên máy này.</p>
          <label className="switch-row">
            <span className="switch-text">
              <span className="switch-label">Nhắc học mỗi ngày lúc {reminderTime}</span>
            </span>
            <input
              type="checkbox"
              role="switch"
              className="switch"
              checked={device.daily}
              disabled={busy}
              onChange={(e) => void run(() => setPushKinds({ daily: e.target.checked, weekly: device.weekly }))}
            />
          </label>
          <label className="switch-row">
            <span className="switch-text">
              <span className="switch-label">Báo cáo tuần (Chủ nhật, 18:00)</span>
            </span>
            <input
              type="checkbox"
              role="switch"
              className="switch"
              checked={device.weekly}
              disabled={busy}
              onChange={(e) => void run(() => setPushKinds({ daily: device.daily, weekly: e.target.checked }))}
            />
          </label>
          <div className="settings-actions">
            <Button onClick={test} disabled={busy}>
              Gửi thử
            </Button>
            <Button onClick={() => void run(disablePush, 'Đã tắt thông báo đẩy trên máy này')} disabled={busy}>
              Tắt thông báo đẩy
            </Button>
          </div>
        </>
      ) : (
        <div className="settings-actions">
          <Button variant="primary" disabled={busy} onClick={() => void run(() => enablePush({ daily: true, weekly: true }), 'Đã bật thông báo đẩy')}>
            Bật thông báo đẩy
          </Button>
        </div>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </>
  )
}
