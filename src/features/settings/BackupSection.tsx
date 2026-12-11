import { useState, type ChangeEvent } from 'react'
import { backupFileName, exportBackup } from '../../db/backup'
import { getDb } from '../../db/db'
import { getMeta } from '../../db/settings'
import { useLiveQuery } from '../../hooks/useLiveQuery'
import { downloadText } from '../../lib/download'
import { formatDateTime } from '../../lib/format'
import Button from '../../ui/Button'
import Icon from '../../ui/icons'
import { toast } from '../../ui/toast-store'
import RestoreDialog from '../backup/RestoreDialog'

/** Sao lưu (download the whole database as JSON) and Khôi phục (TK §10), with the last backup time. */
export default function BackupSection() {
  // null = never backed up; undefined = still reading.
  const lastBackupAt = useLiveQuery(() => getMeta<number>(getDb(), 'lastBackupAt').then((v) => v ?? null), [])
  const [busy, setBusy] = useState(false)
  const [restoreText, setRestoreText] = useState<string>()

  const backup = async () => {
    setBusy(true)
    try {
      const file = await exportBackup(getDb())
      downloadText(backupFileName(file.exportedAt), JSON.stringify(file), 'application/json')
      toast.show({ message: 'Đã tải file sao lưu' })
    } catch {
      toast.show({ message: 'Không sao lưu được. Hãy thử lại.' })
    } finally {
      setBusy(false)
    }
  }

  const pickFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget
    const file = input.files?.[0]
    // Cleared at once, so choosing the same file again still fires a change.
    input.value = ''
    if (!file) return
    try {
      setRestoreText(await file.text())
    } catch {
      toast.show({ message: 'Không đọc được file này.' })
    }
  }

  return (
    <>
      <p className="field-hint">File sao lưu chứa mọi tập, từ, tiến độ học, cài đặt và câu chuyện chữ Hán. Hãy cất nó ở nơi an toàn.</p>
      {lastBackupAt !== undefined && (
        <p className="settings-status">
          {lastBackupAt === null ? 'Chưa sao lưu' : `Lần sao lưu gần nhất: ${formatDateTime(lastBackupAt)}`}
        </p>
      )}
      <div className="settings-actions">
        <Button variant="primary" onClick={backup} disabled={busy}>
          <Icon name="download" />
          Sao lưu
        </Button>
        <label className="btn btn-secondary file-pick">
          <Icon name="upload" />
          Khôi phục từ file…
          <input className="visually-hidden" type="file" accept=".json,application/json" onChange={pickFile} />
        </label>
      </div>
      {restoreText !== undefined && <RestoreDialog text={restoreText} onClose={() => setRestoreText(undefined)} />}
    </>
  )
}
