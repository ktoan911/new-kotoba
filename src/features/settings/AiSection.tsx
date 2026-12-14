import { useEffect, useRef, useState, type FormEvent } from 'react'
import { runTask } from '../../ai/client'
import { clearAiConfig, GROQ_MODEL, saveAiConfig, useAiModel } from '../../ai/config'
import { probeTask } from '../../ai/tasks'
import { AiError, errorMessage, type AiConfig } from '../../ai/types'
import Button from '../../ui/Button'
import Icon from '../../ui/icons'

/**
 * Trợ lý AI (spec 2026-12-14 §5.4): the learner pastes their own Groq key; "Kiểm tra và lưu" sends one
 * sample request and saves the key only when it worked. The key is never shown again.
 */
export default function AiSection() {
  const model = useAiModel()
  const [editing, setEditing] = useState(false)
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const probe = useRef<AbortController>(undefined)

  // Leaving Cài đặt drops a check in flight: its key is never saved.
  useEffect(() => () => probe.current?.abort(), [])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const apiKey = key.trim()
    if (!apiKey || busy) return
    const c = new AbortController()
    probe.current = c
    setBusy(true)
    setError(undefined)
    const cfg: AiConfig = { providerId: 'groq', modelId: GROQ_MODEL, apiKey }
    try {
      await runTask(probeTask(), { config: cfg, signal: c.signal })
      if (c.signal.aborted) return
      saveAiConfig(cfg)
      setKey('')
      setEditing(false)
    } catch (err) {
      if (c.signal.aborted) return
      setError(err instanceof AiError ? errorMessage(err) : 'Trình duyệt không cho lưu khóa. Thử thoát chế độ ẩn danh.')
    } finally {
      if (probe.current === c) {
        probe.current = undefined
        setBusy(false)
      }
    }
  }

  const cancel = () => {
    probe.current?.abort()
    probe.current = undefined
    setBusy(false)
    setEditing(false)
    setError(undefined)
    setKey('')
  }

  if (model && !editing) {
    return (
      <>
        <p className="settings-status" role="status">
          Đã thiết lập trên thiết bị này · Groq · <span className="ai-model">{model}</span>
        </p>
        <p className="field-hint">
          Luyện giao tiếp mở từ màn Học. Trợ lý chỉ gửi dữ liệu khi bạn bấm nút gửi.
        </p>
        <div className="settings-actions">
          <Button onClick={() => setEditing(true)}>Đổi khóa</Button>
          <Button variant="danger" onClick={clearAiConfig}>
            Xóa khóa
          </Button>
        </div>
      </>
    )
  }

  return (
    <form className="sync-form" onSubmit={submit}>
      <p className="field-hint">
        Dán khóa API Groq của bạn (tạo ở console.groq.com) để sửa câu tiếng Nhật và luyện hội thoại. Model:{' '}
        <span className="ai-model">{GROQ_MODEL}</span>. Mỗi lượt gửi tốn vài trăm token; gói miễn phí có giới
        hạn số lượt mỗi ngày.
      </p>
      <div className="field">
        <label className="field-label" htmlFor="ai-key">
          Khóa API Groq
        </label>
        <input
          id="ai-key"
          className="input"
          type="password"
          autoComplete="off"
          spellCheck={false}
          placeholder="gsk_…"
          value={key}
          onChange={(e) => setKey(e.target.value)}
          aria-describedby="ai-key-hint"
          required
        />
        <p className="field-hint" id="ai-key-hint">
          Khóa chỉ lưu trên trình duyệt này, không vào file sao lưu hay đồng bộ. Ai dùng được máy này cũng đọc
          được nó. Kiểm tra gửi một câu mẫu tới Groq.
        </p>
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="settings-actions">
        <Button variant="primary" type="submit" disabled={busy}>
          <Icon name="assistant" />
          {busy ? 'Đang kiểm tra…' : 'Kiểm tra và lưu'}
        </Button>
        {editing && (
          <Button onClick={cancel}>Hủy</Button>
        )}
      </div>
    </form>
  )
}
