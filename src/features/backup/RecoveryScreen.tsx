import { useState, type ChangeEvent } from 'react'
import { backupFileName, exportBackup, restoreBackup, validateBackup, wipeAll, type BackupFile } from '../../db/backup'
import { getDb } from '../../db/db'
import { downloadText } from '../../lib/download'
import Button from '../../ui/Button'
import Icon from '../../ui/icons'

const CONFIRM_WORD = 'XÓA'

/** Starts the app again on `hash` (the root boundary is outside the router, so no navigation API here). */
function restartAt(hash: string): void {
  window.location.hash = hash
  window.location.reload()
}

/**
 * Fallback of the root error boundary. When the app cannot render at all (for example after a damaged
 * backup), the learner can still reach Cài đặt, save what is there, restore another backup or wipe,
 * without dev tools. Everything here talks to the database directly.
 */
export default function RecoveryScreen() {
  const [message, setMessage] = useState<string>()
  const [file, setFile] = useState<BackupFile>()
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)

  const run = async (work: () => Promise<void>, failure: string) => {
    setBusy(true)
    setMessage(undefined)
    try {
      await work()
    } catch (e) {
      setMessage(e instanceof Error && e.message.startsWith('File sao lưu') ? e.message : failure)
    } finally {
      setBusy(false)
    }
  }

  const backup = () =>
    run(async () => {
      const f = await exportBackup(getDb())
      downloadText(backupFileName(f.exportedAt), JSON.stringify(f), 'application/json')
      setMessage('Đã tải file sao lưu.')
    }, 'Không sao lưu được dữ liệu hiện tại.')

  const pick = (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget
    const chosen = input.files?.[0]
    input.value = ''
    if (!chosen) return
    void run(async () => {
      setFile(undefined)
      setFile(validateBackup(await chosen.text()))
    }, 'Đây không phải file sao lưu của Kotoba')
  }

  const restore = () =>
    run(async () => {
      if (!file) return
      await restoreBackup(getDb(), file)
      restartAt('#/')
    }, 'Không khôi phục được, dữ liệu cũ vẫn giữ nguyên.')

  const wipe = () =>
    run(async () => {
      await wipeAll(getDb())
      restartAt('#/')
    }, 'Không xóa được, dữ liệu vẫn còn nguyên.')

  return (
    <div className="error-state" role="alert">
      <div className="empty-state-mark error-state-mark">
        <Icon name="alert" />
      </div>
      <p className="error-state-title">Đã có lỗi xảy ra. Hãy tải lại trang.</p>
      <div className="empty-state-actions">
        <Button variant="primary" onClick={() => window.location.reload()}>
          Tải lại
        </Button>
        <Button onClick={() => restartAt('#/settings')}>Mở Cài đặt</Button>
      </div>
      <details className="recovery">
        <summary>Vẫn lỗi sau khi tải lại?</summary>
        <p>Có thể dữ liệu bị hỏng. Hãy tải bản sao lưu của dữ liệu hiện tại trước, rồi khôi phục từ một file sao lưu khác hoặc xóa toàn bộ dữ liệu.</p>
        <div className="empty-state-actions">
          <Button onClick={backup} disabled={busy}>
            Tải file sao lưu
          </Button>
          <label className="btn btn-secondary file-pick">
            Khôi phục từ file…
            <input className="visually-hidden" type="file" accept=".json,application/json" onChange={pick} disabled={busy} />
          </label>
        </div>
        {file && (
          <div className="empty-state-actions">
            <Button variant="primary" onClick={restore} disabled={busy}>
              Thay toàn bộ dữ liệu bằng file này ({file.notes.length} từ)
            </Button>
          </div>
        )}
        <label className="field-label" htmlFor="recovery-confirm">
          Gõ {CONFIRM_WORD} để xóa toàn bộ dữ liệu
        </label>
        <input
          id="recovery-confirm"
          className="input"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          autoComplete="off"
        />
        <div className="empty-state-actions">
          <Button variant="danger" onClick={wipe} disabled={busy || typed.normalize('NFC') !== CONFIRM_WORD}>
            Xóa toàn bộ dữ liệu
          </Button>
        </div>
        {message && <p role="status">{message}</p>}
      </details>
    </div>
  )
}
