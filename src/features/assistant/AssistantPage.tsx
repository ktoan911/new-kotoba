import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { agent, useAgent, type ChatItem } from '../../ai/agent/store'
import { useAiReady } from '../../ai/config'
import { useOnline } from '../../hooks/useOnline'
import Button, { LinkButton } from '../../ui/Button'
import EmptyState from '../../ui/EmptyState'
import Icon from '../../ui/icons'
import '../../ui/chat.css'
import './assistant.css'

/** What the empty chat offers to send. */
const SUGGESTIONS = [
  'Từ nào mình hay quên nhất?',
  'Thêm 5 từ N5 về đồ ăn vào tập mới tên "Đồ ăn"',
  'Phân biệt 用意 và 準備',
  'Mình nên ôn thế nào trong 10 phút?',
]

/** Messages longer than this are refused (a pasted list for import_text fits). */
const MESSAGE_MAX = 20_000

function Item({ item, busy }: { item: ChatItem; busy: boolean }) {
  switch (item.kind) {
    case 'user':
      return (
        <li className="bubble bubble-learner">
          <span className="bubble-name">Bạn</span>
          <p className="bubble-text">{item.text}</p>
        </li>
      )
    case 'assistant':
      return (
        <li className="bubble bubble-character assistant-bubble">
          <span className="bubble-name">Trợ lý</span>
          {item.done.length > 0 && (
            <ul className="assistant-done" aria-label="Đã làm">
              {item.done.map((line, i) => (
                <li key={i}>
                  <Icon name="check" size={16} />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          )}
          {item.text && <p className="bubble-text">{item.text}</p>}
          {item.navigate && (
            <Link className="assistant-open" to={item.navigate}>
              Mở lại màn này
            </Link>
          )}
        </li>
      )
    case 'confirm':
      return (
        <li className="assistant-confirm" aria-label="Cần xác nhận">
          <p className="assistant-confirm-text">
            <Icon name="alert" size={18} />
            <span>{item.summary}?</span>
          </p>
          {item.status === 'pending' ? (
            <div className="practice-actions">
              <Button variant="danger" onClick={() => void agent.approve()} disabled={busy}>
                Xác nhận
              </Button>
              <Button onClick={() => void agent.cancel()} disabled={busy}>
                Hủy
              </Button>
            </div>
          ) : (
            <p className="field-hint">{item.status === 'approved' ? 'Đã xác nhận.' : 'Đã hủy.'}</p>
          )}
        </li>
      )
    case 'error':
      return (
        <li className="assistant-error" role="alert">
          {item.text}
        </li>
      )
  }
}

/**
 * Trợ lý (spec 2026-12-14 §5.8): a chat that answers questions and does anything the learner can do in the
 * app through tools; work that cannot be undone waits for Xác nhận. The chat lives in memory (`agent`).
 */
export default function AssistantPage() {
  const ready = useAiReady()
  const online = useOnline()
  const { items, busy, waitMs, navigateTo } = useAgent()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [draft, setDraft] = useState(() => params.get('q') ?? '')
  const boxId = useId()
  const box = useRef<HTMLTextAreaElement>(null)
  const end = useRef<HTMLDivElement>(null)

  // ?q= (from Thống kê) fills the box once; the address then loses it.
  useEffect(() => {
    if (params.has('q')) setParams({}, { replace: true })
  }, [params, setParams])

  useEffect(() => {
    end.current?.scrollIntoView?.({ block: 'end' })
  }, [items.length, busy])

  useEffect(() => agent.attach(), [])

  // open_screen: go there once the reply is on screen.
  useEffect(() => {
    if (!navigateTo) return
    agent.tookNavigation()
    navigate(navigateTo)
  }, [navigateTo, navigate])

  const length = [...draft.trim()].length
  const canSend = ready && online && !busy && length > 0 && length <= MESSAGE_MAX

  const send = (text = draft) => {
    if (!ready || !online || busy || !text.trim()) return
    void agent.send(text)
    setDraft('')
    box.current?.focus()
  }

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing) {
      e.preventDefault()
      if (canSend) send()
    }
  }

  if (!ready) {
    return (
      <div className="page assistant-page">
        <h1 className="page-title">Trợ lý</h1>
        <EmptyState
          icon="assistant"
          title="Chưa thiết lập trợ lý AI"
          body={<p>Dán khóa API Groq của bạn ở Cài đặt để trợ lý trả lời và làm việc trong app giúp bạn.</p>}
          actions={
            <LinkButton variant="primary" to="/settings">
              Thiết lập AI
            </LinkButton>
          }
        />
      </div>
    )
  }

  return (
    <div className="page assistant-page">
      <header className="page-head">
        <div className="page-head-text">
          <h1 className="page-title">Trợ lý</h1>
          <p className="page-sub">Hỏi về tiếng Nhật, hoặc nhờ làm mọi việc trong app: thêm thẻ, quản lý tập, đổi cài đặt…</p>
        </div>
        {items.length > 0 && (
          <div className="page-head-actions">
            <Button onClick={agent.reset}>Cuộc mới</Button>
          </div>
        )}
      </header>

      {items.length === 0 ? (
        <section className="assistant-empty" aria-label="Gợi ý">
          {SUGGESTIONS.map((s) => (
            <button key={s} type="button" className="assistant-suggestion" onClick={() => send(s)} disabled={!online}>
              {s}
            </button>
          ))}
        </section>
      ) : (
        <ol className="chat assistant-chat" aria-label="Cuộc trò chuyện" aria-live="polite">
          {items.map((it, i) => (
            <Item key={i} item={it} busy={busy} />
          ))}
        </ol>
      )}

      {busy && (
        <div className="practice-actions assistant-busy">
          <span className="practice-busy" role="status">
            {waitMs > 0 ? `Đang chờ hạn mức Groq (khoảng ${Math.ceil(waitMs / 1000)} giây)…` : 'Đang làm…'}
          </span>
          <Button onClick={agent.stop}>Dừng</Button>
        </div>
      )}
      <div ref={end} />

      <div className="assistant-composer panel">
        <label className="visually-hidden" htmlFor={boxId}>
          Nhắn cho trợ lý
        </label>
        <textarea
          ref={box}
          id={boxId}
          className="input assistant-box"
          rows={2}
          placeholder="Nhắn cho trợ lý…"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          aria-describedby={`${boxId}-hint`}
        />
        <div className="assistant-composer-row">
          <p className="field-hint" id={`${boxId}-hint`}>
            {online ? 'Gửi tới Groq kèm danh sách tập. Ctrl+Enter để gửi.' : 'Mất kết nối. Bạn vẫn có thể gõ tiếp.'}
          </p>
          <Button variant="primary" onClick={() => send()} disabled={!canSend}>
            Gửi
          </Button>
        </div>
      </div>
    </div>
  )
}
