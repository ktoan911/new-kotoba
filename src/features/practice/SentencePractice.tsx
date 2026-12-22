import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { runTask } from '../../ai/client'
import { situationsTask, type WordSituation } from '../../ai/kaiwa'
import { correctionTask, SENTENCE_MAX, type Correction, type CorrectionSituation } from '../../ai/tasks'
import { errorMessage } from '../../ai/types'
import { getDb } from '../../db/db'
import { recordUse } from '../../db/roadmap'
import type { Note } from '../../db/types'
import { useHasVoice } from '../../hooks/useHasVoice'
import { useSettings } from '../../hooks/useLiveQuery'
import { speak } from '../../lib/speech'
import Button from '../../ui/Button'
import Icon from '../../ui/icons'
import { chipWord, STATUS_TEXT, STATUS_TONE } from './feedback'
import { useKaiwaLevel } from './kaiwa/shared'

interface Feedback {
  sentence: string
  targets: Note[]
  correction: Correction
  clipped: boolean
}

const codePoints = (s: string) => [...s].length

/** What the send button will send, in one line under it (spec §5.3). */
function sendsLine(targets: number, situation: boolean): string {
  const base = targets === 0 ? 'Gửi tới DeepInfra: câu của bạn' : `Gửi tới DeepInfra: câu của bạn và ${targets} thẻ (hai mặt)`
  return `${base}${situation ? ', kèm tình huống' : ''}.`
}

/** The situation a sentence answers ("Đặt vào tình huống"). */
function SituationCard({
  situation,
  n,
  total,
  word,
  say,
  onLeave,
}: {
  situation: WordSituation
  n: number
  total: number
  word: string
  say?: (t: string) => void
  onLeave: () => void
}) {
  return (
    <section className="kaiwa-situation" aria-label="Tình huống">
      <p className="field-label">
        Tình huống {n}/{total} · dùng từ <span lang="ja">{word}</span>
      </p>
      <p>{situation.situationVi}</p>
      {situation.partnerJa && (
        <div className="bubble bubble-character kaiwa-situation-partner">
          <p className="bubble-text" lang="ja">
            {situation.partnerJa}
          </p>
          <div className="bubble-tools">
            {say && (
              <Button variant="ghost" className="bubble-btn" onClick={() => say(situation.partnerJa!)}>
                <Icon name="speaker" />
                Nghe
              </Button>
            )}
            {situation.partnerVi && (
              <details className="bubble-more">
                <summary>Xem nghĩa</summary>
                <p>{situation.partnerVi}</p>
              </details>
            )}
          </div>
        </div>
      )}
      {situation.tipVi && (
        <details className="bubble-more">
          <summary>Mẹo dùng từ</summary>
          <p>{situation.tipVi}</p>
        </details>
      )}
      <Button variant="ghost" onClick={onLeave}>
        Thôi, đặt câu tự do
      </Button>
    </section>
  )
}

/**
 * Đặt câu: target-word chips, the sentence box, Nhận góp ý / Dừng, and the correction. With target words,
 * "Đặt vào tình huống" gives each word a small real-life situation (who, where, what to get across) so the
 * sentence answers something, and the correction then judges it in that situation and shows other ways to say it.
 */
export default function SentencePractice({ initialTargets, online }: { initialTargets: Note[]; online: boolean }) {
  const ids = useId()
  const [level] = useKaiwaLevel()
  const [situations, setSituations] = useState<WordSituation[]>()
  const [current, setCurrent] = useState(0)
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
    const sit = situations?.[current]
    const sentTargets = sit ? targets.filter((_, i) => i === sit.index - 1) : targets
    const context: CorrectionSituation | undefined = sit ? { situationVi: sit.situationVi, partnerJa: sit.partnerJa } : undefined
    let built
    try {
      built = correctionTask(
        sentence,
        sentTargets.map((n) => ({ front: n.front, back: n.back })),
        context,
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
      // The target words the sentence used count as written (Lộ trình, Kho từ).
      const used = correction.targets.filter((t) => t.used).map((t) => sentTargets[t.index - 1]?.id).filter((id): id is string => !!id)
      void recordUse(getDb(), used, 'sentence').catch(() => {})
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

  /** "Đặt vào tình huống": one request for a situation per target word. */
  const makeSituations = async () => {
    if (busy || !online || targets.length === 0) return
    let spec
    try {
      spec = situationsTask(
        targets.map((n) => ({ front: n.front, back: n.back })),
        level,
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
      const found = await runTask(spec, { signal: c.signal })
      if (c.signal.aborted) return
      setSituations(found)
      setCurrent(0)
      setFeedback(undefined)
      setDraft('')
    } catch (e) {
      if (!c.signal.aborted) setError(errorMessage(e))
    } finally {
      if (ctrl.current === c) {
        ctrl.current = undefined
        setBusy(false)
        box.current?.focus()
      }
    }
  }

  const nextSituation = () => {
    setCurrent((i) => i + 1)
    setFeedback(undefined)
    setDraft('')
    box.current?.focus()
  }

  const leaveSituations = () => {
    setSituations(undefined)
    setFeedback(undefined)
    box.current?.focus()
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
                <span lang="ja">{chipWord(n.front)}</span>
                <button
                  type="button"
                  className="target-remove"
                  aria-label={`Bỏ từ ${chipWord(n.front)}`}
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

      {targets.length > 0 && !situations && (
        <div className="practice-actions">
          <Button onClick={() => void makeSituations()} disabled={!online || busy}>
            <Icon name="assistant" />
            Đặt vào tình huống
          </Button>
          <span className="field-hint">Mỗi từ một tình huống thật để bạn nói, thay vì đặt câu suông.</span>
        </div>
      )}

      {situations && situations[current] && (
        <SituationCard
          situation={situations[current]}
          n={current + 1}
          total={situations.length}
          word={chipWord(targets[situations[current].index - 1]?.front ?? '')}
          say={hasVoice ? say : undefined}
          onLeave={leaveSituations}
        />
      )}

      <div className="field">
        <label className="field-label" htmlFor={`${ids}-box`}>
          {situations ? 'Bạn sẽ nói' : 'Câu của bạn'}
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
        {sendsLine(situations ? 1 : targets.length, !!situations)} Ctrl+Enter để gửi.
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
                const word = chipWord(feedback.targets[t.index - 1]?.front ?? '')
                return (
                  <li key={t.index} className={t.used ? 'chip chip-success' : 'chip chip-muted'}>
                    {t.used ? <Icon name="check" size={14} /> : null}
                    <span lang="ja">{word}</span> {t.used ? 'đã dùng' : 'chưa dùng'}
                  </li>
                )
              })}
            </ul>
          )}
          {feedback.correction.altJa.length > 0 && (
            <div>
              <p className="field-label">Cách nói khác</p>
              <ul className="practice-notes" aria-label="Cách nói khác">
                {feedback.correction.altJa.map((a, i) => (
                  <li key={i}>
                    <span lang="ja">{a}</span>
                    {hasVoice && (
                      <Button variant="ghost" className="bubble-btn" onClick={() => say(a)}>
                        <Icon name="speaker" />
                        Nghe
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {feedback.clipped && <p className="field-hint">Đã rút gọn mặt thẻ dài trước khi gửi.</p>}
          <div className="practice-actions">
            <Button onClick={retry}>Sửa và thử lại</Button>
            {situations && current + 1 < situations.length && (
              <Button variant="primary" onClick={nextSituation}>
                Tình huống tiếp
              </Button>
            )}
          </div>
        </section>
      )}
    </section>
  )
}
