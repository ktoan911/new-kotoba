import { useEffect, useId, useLayoutEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import type { CardContext } from '../../ai/agent/cardContext'
import { agent, useAgent, type ChatItem } from '../../ai/agent/store'
import { getDb } from '../../db/db'
import { deckPath } from '../../lib/decks'
import { chipWord } from '../practice/feedback'
import { useAiReady } from '../../ai/config'
import { useOnline } from '../../hooks/useOnline'
import Button, { LinkButton } from '../../ui/Button'
import EmptyState from '../../ui/EmptyState'
import Markdown from './Markdown'
import { IMAGES_PER_MESSAGE, ImageError, prepareImage } from './image'
import Icon from '../../ui/icons'
import '../../ui/chat.css'
import './assistant.css'

/** What the empty chat offers to send. */
const SUGGESTIONS = [
  'Hôm nay mình cần học gì?',
  'Từ nào mình hay quên nhất?',
  'Thêm 5 từ N5 về đồ ăn vào tập mới tên "Đồ ăn"',
  'Phân biệt 用意 và 準備',
  'Mình nên ôn thế nào trong 10 phút?',
]

/** Messages longer than this are refused (a pasted list for import_text fits). */
const MESSAGE_MAX = 20_000

/** One tap questions about the card the learner came from. */
const CARD_PROMPTS = ['Giải thích từ này', 'Cho thêm ví dụ', 'Phân biệt với từ gần nghĩa', 'Mẹo nhớ từ này'] as const

/** The card behind "Hỏi AI về thẻ này", as the assistant tells the model; null when it is gone. */
async function loadCardContext(noteId: string): Promise<CardContext | null> {
  const d = getDb()
  const note = await d.notes.get(noteId)
  if (!note) return null
  const decks = await d.decks.toArray()
  return { noteId, word: chipWord(note.front), deck: deckPath(decks, note.deckId), front: note.front, back: note.back }
}

/** Within this many pixels of the bottom, the chat counts as read to the end and follows new messages. */
const PINNED_SLACK = 48

/**
 * The chat's own scroller, kept at the newest message: on entering the screen, on each new message, and while
 * pictures load or the composer grows, as long as the learner has not scrolled up to read older ones.
 */
function useStickToBottom(deps: readonly unknown[]) {
  const scroller = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const pinned = useRef(true)
  const toBottom = () => {
    const el = scroller.current
    if (el) el.scrollTop = el.scrollHeight
  }
  const onScroll = () => {
    const el = scroller.current
    if (el) pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight <= PINNED_SLACK
  }
  // Before the first paint: the screen opens on the newest message, not the first.
  useLayoutEffect(() => {
    if (pinned.current) toBottom()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return
    const watch = new ResizeObserver(() => {
      if (pinned.current) toBottom()
    })
    if (scroller.current) watch.observe(scroller.current)
    if (content.current) watch.observe(content.current)
    return () => watch.disconnect()
  }, [])
  /** After the learner sends: show their message whatever they were reading. */
  const follow = () => {
    pinned.current = true
    toBottom()
  }
  return { scroller, content, onScroll, follow }
}

function Item({ item, busy }: { item: ChatItem; busy: boolean }) {
  switch (item.kind) {
    case 'user':
      return (
        <li className="bubble bubble-learner">
          <span className="bubble-name">Bạn</span>
          {item.images && item.images.length > 0 && (
            <div className="bubble-images">
              {item.images.map((src, i) => (
                <img key={i} src={src} alt={`Ảnh đã gửi ${i + 1}`} />
              ))}
            </div>
          )}
          {item.about && (
            <p className="assistant-about-tag">
              Về thẻ: <span lang="ja">{item.about.word}</span>
            </p>
          )}
          {item.text && <p className="bubble-text">{item.text}</p>}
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
          {item.text && <Markdown className="bubble-text" text={item.text} />}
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
  const picker = useRef<HTMLInputElement>(null)
  const [images, setImages] = useState<string[]>([])
  const [preparing, setPreparing] = useState(0)
  const [imageError, setImageError] = useState('')

  // ?q= (from Thống kê) fills the box once; the address then loses it.
  // ?the= (from "Hỏi AI về thẻ này" in Học or Thẻ ghi nhớ) attaches that card to the next message.
  const [about, setAbout] = useState<CardContext | null>(null)
  const theNote = params.get('the')
  useEffect(() => {
    if (theNote) {
      void loadCardContext(theNote).then((c) => {
        if (!c) return
        setAbout(c)
        box.current?.focus()
      })
    }
    if (params.has('q') || params.has('the')) setParams({}, { replace: true })
  }, [params, setParams, theNote])

  const { scroller, content, onScroll, follow } = useStickToBottom([items, busy, ready])

  useEffect(() => agent.attach(), [])

  // open_screen: go there once the reply is on screen.
  useEffect(() => {
    if (!navigateTo) return
    agent.tookNavigation()
    navigate(navigateTo)
  }, [navigateTo, navigate])

  const length = [...draft.trim()].length
  const canSend = ready && online && !busy && preparing === 0 && (length > 0 || images.length > 0) && length <= MESSAGE_MAX

  const send = (text = draft, pictures = images) => {
    if (!ready || !online || busy || preparing > 0 || (!text.trim() && pictures.length === 0)) return
    void agent.send(text, pictures, about ?? undefined)
    setAbout(null)
    follow()
    setDraft('')
    setImages([])
    setImageError('')
    box.current?.focus()
  }

  /** Scales the chosen or pasted pictures down and adds them, up to `IMAGES_PER_MESSAGE`. */
  const addImages = async (files: File[]) => {
    const pictures = files.filter((f) => f.type.startsWith('image/'))
    if (pictures.length === 0) return
    const room = IMAGES_PER_MESSAGE - images.length
    setImageError(pictures.length > room ? `Mỗi tin nhắn gửi được tối đa ${IMAGES_PER_MESSAGE} ảnh.` : '')
    const take = pictures.slice(0, Math.max(0, room))
    if (take.length === 0) return
    setPreparing((n) => n + take.length)
    for (const f of take) {
      try {
        const url = await prepareImage(f)
        setImages((cur) => (cur.length < IMAGES_PER_MESSAGE ? [...cur, url] : cur))
      } catch (e) {
        setImageError(e instanceof ImageError ? e.message : 'Không đọc được ảnh này.')
      } finally {
        setPreparing((n) => n - 1)
      }
    }
  }

  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const files = [...e.clipboardData.files].filter((f) => f.type.startsWith('image/'))
    if (files.length === 0) return
    e.preventDefault()
    void addImages(files)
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
          body={<p>Hãy đăng nhập lại để dùng trợ lý AI.</p>}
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
    <div className="page assistant-page assistant-chat-page">
      <header className="page-head assistant-head">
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

      <div className="assistant-scroll" ref={scroller} onScroll={onScroll}>
        <div ref={content}>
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
                {waitMs > 0 ? `Đang chờ hạn mức AI (khoảng ${Math.ceil(waitMs / 1000)} giây)…` : 'Đang làm…'}
              </span>
              <Button onClick={agent.stop}>Dừng</Button>
            </div>
          )}
        </div>
      </div>

      <div className="assistant-composer">
        {about && (
          <div className="assistant-about" role="group" aria-label="Thẻ đang hỏi">
            <div className="assistant-about-head">
              <span className="chip chip-primary">
                Hỏi về thẻ: <span lang="ja">{about.word}</span>
              </span>
              <button type="button" className="icon-btn" aria-label="Bỏ thẻ đang hỏi" onClick={() => setAbout(null)}>
                <Icon name="close" size={16} />
              </button>
            </div>
            <div className="assistant-about-prompts">
              {CARD_PROMPTS.map((p) => (
                <button key={p} type="button" className="assistant-suggestion assistant-prompt" onClick={() => send(p, images)} disabled={!ready || !online || busy || preparing > 0}>
                  {p}
                </button>
              ))}
            </div>
          </div>
        )}
        {(images.length > 0 || preparing > 0) && (
          <ul className="assistant-attachments" aria-label="Ảnh đính kèm">
            {images.map((src, i) => (
              <li key={src.slice(-32) + i}>
                <img src={src} alt={`Ảnh đính kèm ${i + 1}`} />
                <button
                  type="button"
                  className="assistant-attachment-remove"
                  aria-label={`Bỏ ảnh ${i + 1}`}
                  onClick={() => setImages((cur) => cur.filter((_, j) => j !== i))}
                >
                  <Icon name="close" size={16} />
                </button>
              </li>
            ))}
            {preparing > 0 && (
              <li className="assistant-attachment-busy" role="status">
                Đang xử lý ảnh…
              </li>
            )}
          </ul>
        )}
        {imageError && (
          <p className="form-error" role="alert">
            {imageError}
          </p>
        )}
        <input
          ref={picker}
          type="file"
          accept="image/*"
          multiple
          hidden
          aria-label="Chọn ảnh"
          onChange={(e) => {
            void addImages([...(e.target.files ?? [])])
            e.target.value = ''
          }}
        />
        <div className="assistant-input-row">
          <button
            type="button"
            className="icon-btn assistant-attach"
            onClick={() => picker.current?.click()}
            disabled={busy || images.length + preparing >= IMAGES_PER_MESSAGE}
            aria-label="Đính kèm ảnh"
          >
            <Icon name="image" size={20} />
          </button>
          <label className="visually-hidden" htmlFor={boxId}>
            Nhắn cho trợ lý
          </label>
          <textarea
            ref={box}
            id={boxId}
            className="input assistant-box"
            rows={1}
            placeholder="Nhắn cho trợ lý…"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={onKeyDown}
            onPaste={onPaste}
            aria-describedby={`${boxId}-hint`}
          />
          <Button variant="primary" className="assistant-send" onClick={() => send()} disabled={!canSend}>
            Gửi
          </Button>
        </div>
        <p className="field-hint assistant-hint" id={`${boxId}-hint`}>
          {online
            ? 'Gửi tới DeepInfra kèm danh sách tập và ảnh đính kèm. Dán ảnh bằng Ctrl+V. Ctrl+Enter để gửi.'
            : 'Mất kết nối. Bạn vẫn có thể gõ tiếp.'}
        </p>
      </div>
    </div>
  )
}
