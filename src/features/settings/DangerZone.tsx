import { useState } from 'react'
import { useAccount } from '../../account/account'
import { wipeAll } from '../../db/backup'
import { getDb } from '../../db/db'
import Button from '../../ui/Button'
import Dialog from '../../ui/Dialog'
import Icon from '../../ui/icons'
import { toast } from '../../ui/toast-store'

/** The word to type, in NFC (precomposed Ó); the input is NFC-normalized too, so a combining accent matches. */
const CONFIRM_WORD = 'XÓA'

/** Vùng nguy hiểm: wipe every table after typing "XÓA" in a dialog (requirements §6.6). */
export default function DangerZone() {
  // Signed in, the wipe is synced like any other delete: the account's other devices and the server lose it too.
  const synced = useAccount() !== null
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const confirmed = typed.normalize('NFC') === CONFIRM_WORD

  const close = () => {
    setOpen(false)
    setTyped('')
    setError(undefined)
  }

  const wipe = async () => {
    setBusy(true)
    setError(undefined)
    try {
      await wipeAll(getDb())
    } catch {
      setError('Không xóa được, dữ liệu vẫn còn nguyên. Hãy thử lại.')
      setBusy(false)
      return
    }
    setBusy(false)
    close()
    // The dialog makes the page (and the toast region) inert until it has closed.
    setTimeout(() => toast.show({ message: 'Đã xóa toàn bộ dữ liệu' }), 0)
  }

  return (
    <>
      <p>
        {synced
          ? 'Xóa mọi tập, từ và tiến độ học của tài khoản: trên máy này, trên máy chủ và trên mọi máy đăng nhập cùng tài khoản (cài đặt chỉ bị xóa trên máy này). '
          : 'Xóa mọi tập, từ, tiến độ học và cài đặt trên máy này. '}
        <strong>Không hoàn tác được</strong>, hãy sao lưu trước.
      </p>
      <div className="settings-actions">
        <Button variant="danger" onClick={() => setOpen(true)}>
          <Icon name="trash" />
          Xóa toàn bộ dữ liệu
        </Button>
      </div>
      <Dialog
        open={open}
        title="Xóa toàn bộ dữ liệu?"
        onClose={busy ? () => {} : close}
        actions={
          <>
            <Button onClick={close} disabled={busy}>
              Hủy
            </Button>
            <Button variant="danger" onClick={wipe} disabled={!confirmed || busy}>
              Xóa
            </Button>
          </>
        }
      >
        <p>
          {synced
            ? 'Mọi tập, từ và tiến độ học sẽ mất hẳn trên máy này, trên máy chủ và trên các máy khác của tài khoản khi chúng đồng bộ.'
            : 'Mọi dữ liệu của Kotoba trên máy này sẽ mất hẳn.'}
        </p>
        <div className="field">
          <label className="field-label" htmlFor="danger-confirm">
            Gõ XÓA để xác nhận
          </label>
          <input
            id="danger-confirm"
            className="input"
            type="text"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
          />
        </div>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
      </Dialog>
    </>
  )
}
