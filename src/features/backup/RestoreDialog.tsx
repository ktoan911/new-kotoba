import { useMemo, useState } from 'react'
import { useAccount } from '../../account/account'
import { restoreBackup, validateBackup, type BackupFile } from '../../db/backup'
import { getDb } from '../../db/db'
import { formatDateTime } from '../../lib/format'
import Button from '../../ui/Button'
import Dialog from '../../ui/Dialog'
import { toast } from '../../ui/toast-store'

interface RestoreDialogProps {
  /** The backup file's text, as read from a file or pasted. */
  text: string
  onClose: () => void
  /** Called after the data has been replaced (the dialog has already asked to close). */
  onRestored?: () => void
}

const numberFormat = new Intl.NumberFormat('vi-VN')

function check(text: string): { file: BackupFile } | { error: string } {
  try {
    return { file: validateBackup(text) }
  } catch (e) {
    return { error: e instanceof Error && e.message ? e.message : 'Đây không phải file sao lưu của Kotoba' }
  }
}

/**
 * Restores a backup file (TK §10): checks it, shows what it holds, and replaces all data only after the
 * user confirms. An invalid file shows the reason and changes nothing. Used by Nhập and Cài đặt.
 */
export default function RestoreDialog({ text, onClose, onRestored }: RestoreDialogProps) {
  // Signed in, the restore is synced: the file's data replaces the account's on the server and its other devices.
  const synced = useAccount() !== null
  const checked = useMemo(() => check(text), [text])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()

  if ('error' in checked) {
    return (
      <Dialog open title="Không khôi phục được" onClose={onClose} actions={<Button onClick={onClose}>Đóng</Button>}>
        <p className="form-error" role="alert">
          {checked.error}
        </p>
        <p>Dữ liệu hiện tại không thay đổi.</p>
      </Dialog>
    )
  }

  const { file } = checked
  const counts = [
    `${numberFormat.format(file.decks.length)} tập`,
    `${numberFormat.format(file.notes.length)} từ`,
    `${numberFormat.format(file.cards.length)} thẻ`,
    `${numberFormat.format(file.reviewLogs.length)} lượt ôn`,
  ]

  const confirm = async () => {
    setBusy(true)
    setError(undefined)
    try {
      await restoreBackup(getDb(), file)
    } catch {
      setError('Không khôi phục được, dữ liệu cũ vẫn giữ nguyên. Hãy thử lại.')
      setBusy(false)
      return
    }
    onClose()
    onRestored?.()
    // The dialog makes the page (and the toast region) inert until it has closed.
    setTimeout(() => toast.show({ message: 'Đã khôi phục dữ liệu từ file sao lưu' }), 0)
  }

  return (
    <Dialog
      open
      title="Thay toàn bộ dữ liệu hiện tại?"
      onClose={busy ? () => {} : onClose}
      actions={
        <>
          <Button onClick={onClose} disabled={busy}>
            Hủy
          </Button>
          <Button variant="danger" onClick={confirm} disabled={busy}>
            Thay toàn bộ dữ liệu
          </Button>
        </>
      }
    >
      <p>File sao lưu lúc {formatDateTime(file.exportedAt)} gồm:</p>
      <ul className="restore-counts">
        {counts.map((c) => (
          <li key={c} className="chip chip-primary">
            {c}
          </li>
        ))}
      </ul>
      <p className="restore-warning">
        <strong>Khôi phục sẽ thay toàn bộ dữ liệu hiện tại</strong> (tập, từ, tiến độ học và cài đặt) bằng nội dung
        file này.{' '}
        {synced &&
          'Bạn đang đăng nhập, nên dữ liệu trên máy chủ và trên mọi máy cùng tài khoản cũng bị thay khi đồng bộ, kể cả tiến độ mới hơn file. '}
        Không hoàn tác được.
      </p>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </Dialog>
  )
}
