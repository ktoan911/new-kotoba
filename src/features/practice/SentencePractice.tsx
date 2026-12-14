import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { runTask } from '../../ai/client'
import { correctionTask, SENTENCE_MAX, type Correction, type CorrectionStatus } from '../../ai/tasks'
import { errorMessage } from '../../ai/types'
import type { Note } from '../../db/types'
import { useHasVoice } from '../../hooks/useHasVoice'
import { useSettings } from '../../hooks/useLiveQuery'
import { speak } from '../../lib/speech'
import Button from '../../ui/Button'
import Icon from '../../ui/icons'

const STATUS_TEXT: Record<CorrectionStatus, string> = {
  dung: 'Câu đúng và tự nhiên',
  can_tu_nhien_hon: 'Cách nói tự nhiên hơn',
  can_sua: 'Nên sửa',
  chua_ro_y: 'Chưa rõ ý',
}

const STATUS_TONE: Record<CorrectionStatus, string> = {
  dung: 'chip-success',
  can_tu_nhien_hon: 'chip-info',
  can_sua: 'chip-warning',
  chua_ro_y: 'chip-muted',
}

interface Feedback {
  sentence: string
  targets: Note[]
  correction: Correction
  clipped: boolean
}

const codePoints = (s: string) => [...s].length

/** What the send button will send, in one line under it (spec §5.3). */
function sendsLine(targets: number): string {
  return targets === 0 ? 'Gửi tới Groq: câu của bạn.' : `Gửi tới Groq: câu của bạn và ${targets} thẻ (hai mặt).`
}

/** Đặt câu: target-word chips, the sentence box, Nhận góp ý / Dừng, and the correction. */
export default function SentencePractice({ initialTargets, online }: { initialTargets: Note[]; online: boolean }) {
  const ids = useId()
  const settings = useSettings()
  const hasVoice = useHasVoice('ja-JP')
  const [targets, setTargets] = useState(initialTargets)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const [feedback, setFeedback] = useState<Feedback>()
  const ctrl = useRef<AbortController>(undefined)
  const box = useRef<HTMLTextAreaElement>(null)

  // Leaving the screen drops a request in flight; its reply is never shown.
  useEffect(() => () => ctrl.current?.abort(), [])

  const length = codePoints(draft.trim())
  const tooLong = length > SENTENCE_MAX
  const canSend = online && !busy && length > 0 && !tooLong

  const send = async () => {
    if (!canSend) return
    const sentence = draft.trim()
    const sentTargets = targets
    let built
    try {
      built = correctionTask(
        sentence,
        sentTargets.map((n) => ({ front: n.front, back: n.back })),
      )
    } catch (e) {
      setError(errorMessage(e))
      return
    }
    const c = new AbortController()
    ctrl.current = c
    setBusy(true)
    setError(undefined)
    try {
      const correction = await runTask(built.task, { signal: c.signal })
      if (c.signal.aborted) return
      setFeedback({ sentence, targets: sentTargets, correction, clipped: built.clipped })
    } catch (e) {
      if (c.signal.aborted) return
      setError(errorMessage(e))
    } finally {
      if (ctrl.current === c) {
        ctrl.current = undefined
        setBusy(false)
        // The send button was replaced by Dừng while waiting: give focus back to the sentence.
        box.current?.focus()
      }
    }
  }

  const stop = () => {
    ctrl.current?.abort()
    ctrl.current = undefined
    setBusy(false)
    box.current?.focus()
  }

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // Enter is a new line (and picks a candidate in a Japanese IME); Ctrl/⌘+Enter sends.
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing) {
      e.preventDefault()
      void send()
    }
  }

  const retry = () => {
    setFeedback(undefined)
    box.current?.focus()
  }

  const say = (text: string) => {
    if (settings) speak(text, 'ja-JP', settings.speechRate)
  }

  return (
    <section className="practice-panel panel" aria-labelledby={`${ids}-title`}>
      <h2 className="section-title" id={`${ids}-title`}>
        <span className="section-icon">
          <Icon name="chat" />
        </span>
        Đặt câu
      </h2>

      {targets.length > 0 && (
        <div className="field">
          <span className="field-label" id={`${ids}-targets`}>
            Từ mục tiêu (tùy chọn)
          </span>
          <ul className="target-chips" aria-labelledby={`${ids}-targets`}>
            {targets.map((n) => (
              <li key={n.id} className="chip chip-primary target-chip">
                <span lang="ja">{n.front.split('\n')[0]}</span>
                <button
                  type="button"
                  className="target-remove"
                  aria-label={`Bỏ từ ${n.front.split('\n')[0]}`}
                  onClick={() => setTargets((ts) => ts.filter((t) => t.id !== n.id))}
                >
                  <Icon name="close" size={14} />
                </button>
              </li>
            ))}
          </ul>
          <details className="target-faces">
            <summary>Xem hai mặt thẻ</summary>
            <dl>
              {targets.map((n) => (
                <div key={n.id} className="target-face">
                  <dt lang="ja">{n.front}</dt>
                  <dd>{n.back}</dd>
                </div>
              ))}
            </dl>
          </details>
        </div>
      )}

      <div className="field">
        <label className="field-label" htmlFor={`${ids}-box`}>
          Câu của bạn
        </label>
        <textarea
          ref={box}
          id={`${ids}-box`}
          className="input input-ja practice-box"
          lang="ja"
          rows={3}
          placeholder="明日の準備をします。"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          aria-invalid={tooLong || undefined}
          aria-describedby={`${ids}-count ${ids}-sends`}
        />
        <p className={tooLong ? 'field-hint practice-count form-error' : 'field-hint practice-count'} id={`${ids}-count`}>
          {length}/{SENTENCE_MAX} ký tự{tooLong ? ' · quá dài' : ''}
        </p>
      </div>

      {!online && (
        <p className="practice-offline" role="status">
          Mất kết nối. Bạn vẫn có thể sửa câu đang gõ.
        </p>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      <div className="practice-actions">
        {busy ? (
          <>
            <span className="practice-busy" role="status">
              Đang trả lời…
            </span>
            <Button onClick={stop}>Dừng</Button>
          </>
        ) : (
          <Button variant="primary" onClick={() => void send()} disabled={!canSend}>
            Nhận góp ý
          </Button>
        )}
      </div>
      <p className="field-hint" id={`${ids}-sends`}>
        {sendsLine(targets.length)} Ctrl+Enter để gửi.
      </p>

      {feedback && (
        <section className="practice-result" aria-label="Góp ý">
          <p>
            <span className={`chip ${STATUS_TONE[feedback.correction.status]}`}>
              {STATUS_TEXT[feedback.correction.status]}
            </span>
          </p>
          <p className="practice-sent">
            Câu đã gửi: <span lang="ja">{feedback.sentence}</span>
          </p>
          {feedback.correction.correctedJa && (
            <div className="practice-fixed">
              <p className="practice-fixed-text" lang="ja">
                {feedback.correction.correctedJa}
              </p>
              {hasVoice && (
                <Button variant="ghost" onClick={() => say(feedback.correction.correctedJa!)}>
                  <Icon name="speaker" />
                  Nghe
                </Button>
              )}
            </div>
          )}
          {feedback.correction.notesVi.length > 0 && (
            <ul className="practice-notes">
              {feedback.correction.notesVi.map((n, i) => (
                <li key={i}>{n}</li>
              ))}
            </ul>
          )}
          {feedback.correction.targets.length > 0 && (
            <ul className="target-chips" aria-label="Từ mục tiêu">
              {feedback.correction.targets.map((t) => {
                const word = feedback.targets[t.index - 1]?.front.split('\n')[0] ?? ''
                return (
                  <li key={t.index} className={t.used ? 'chip chip-success' : 'chip chip-muted'}>
                    {t.used ? <Icon name="check" size={14} /> : null}
                    <span lang="ja">{word}</span> {t.used ? 'đã dùng' : 'chưa dùng'}
                  </li>
                )
              })}
            </ul>
          )}
          {feedback.clipped && <p className="field-hint">Đã rút gọn mặt thẻ dài trước khi gửi.</p>}
          <Button onClick={retry}>Sửa và thử lại</Button>
        </section>
      )}
    </section>
  )
}
