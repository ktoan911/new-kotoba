import { useId } from 'react'
import { REGISTER_TEXT, type JlptLevel, type RoleCard } from '../../../ai/kaiwaScenarios'
import type { Note } from '../../../db/types'
import Button from '../../../ui/Button'
import { chipWord } from '../feedback'
import { BusyLine, ErrorLine, SayButton } from './shared'

/** The role card a session runs on: what the learner sees before and during the talk. */
export function CardFacts({ card, level }: { card: RoleCard; level: JlptLevel }) {
  return (
    <dl className="kaiwa-card">
      <div>
        <dt>Bối cảnh</dt>
        <dd>{card.situationVi}</dd>
      </div>
      <div>
        <dt>Việc cần làm</dt>
        <dd>{card.goalVi}</dd>
      </div>
      <div>
        <dt>Nói chuyện với</dt>
        <dd>
          <span lang="ja">{card.partner.name}</span> ({card.partner.roleVi}) · {REGISTER_TEXT[card.register]} · cấp {level}
        </dd>
      </div>
    </dl>
  )
}

/**
 * Step 2 of Nhập vai (the pre-task): the card, its steps, the words to try and, folded, a few ways to say
 * things (task first: the learner tries with what they have).
 */
export default function RoleCardView({
  card,
  attempt,
  focus,
  level,
  words,
  useWords,
  onUseWords,
  online,
  busy,
  error,
  onStart,
  onStop,
  onBack,
  say,
}: {
  card: RoleCard
  /** 2 and up: "Làm lại" */
  attempt: number
  /** what to try this round (from the debrief) */
  focus: string[]
  level: JlptLevel
  words: Note[] | undefined
  useWords: boolean
  onUseWords: (on: boolean) => void
  online: boolean
  busy: boolean
  error?: string
  onStart: () => void
  onStop: () => void
  onBack: () => void
  say?: (t: string) => void
}) {
  const ids = useId()
  return (
    <section className="practice-panel panel" aria-labelledby={`${ids}-title`}>
      <h2 className="section-title" id={`${ids}-title`}>
        Thẻ vai: {card.title}
        {attempt > 1 && <span className="chip chip-info kaiwa-attempt">Lần {attempt}</span>}
      </h2>
      <CardFacts card={card} level={level} />
      {attempt > 1 && focus.length > 0 && (
        <div className="kaiwa-focus">
          <p className="field-label">Lần này thử dùng</p>
          <ul aria-label="Lần này thử dùng">
            {focus.map((f, i) => (
              <li key={i} lang={/[぀-ヿ㐀-鿿]/.test(f) ? 'ja' : undefined}>
                {f}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div>
        <p className="field-label" id={`${ids}-steps`}>
          Các bước
        </p>
        <ol className="kaiwa-steps" aria-labelledby={`${ids}-steps`}>
          {card.stepsVi.map((s, i) => (
            <li key={i}>{s}</li>
          ))}
        </ol>
      </div>
      {words && words.length > 0 && (
        <div>
          <label className="switch-row">
            <span className="switch-text">
              <span className="switch-label">Thử dùng từ đang học</span>
              <span className="switch-hint">Nhân vật sẽ tạo dịp để bạn dùng các từ này, không ép.</span>
            </span>
            <input type="checkbox" role="switch" className="switch" checked={useWords} onChange={(e) => onUseWords(e.target.checked)} />
          </label>
          {useWords && (
            <ul className="target-chips" aria-label="Từ đang học">
              {words.map((n) => (
                <li key={n.id} className="chip chip-primary target-chip">
                  <span lang="ja">{chipWord(n.front)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {card.phrases.length > 0 && (
        <details className="kaiwa-phrases">
          <summary>Xem trước vài cách nói (nên tự thử trước)</summary>
          <ul>
            {card.phrases.map((p, i) => (
              <li key={i}>
                <span lang="ja">{p.ja}</span> <SayButton text={p.ja} say={say} />
                <span className="kaiwa-phrase-vi">{p.vi}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {!online && <p className="practice-offline">Mất kết nối. Kết nối mạng để bắt đầu.</p>}
      <ErrorLine error={error} />
      {busy ? (
        <BusyLine label="Nhân vật đang vào vai…" onStop={onStop} />
      ) : (
        <div className="practice-actions">
          <Button variant="primary" onClick={onStart} disabled={!online || words === undefined}>
            Bắt đầu
          </Button>
          <Button onClick={onBack}>Chọn tình huống khác</Button>
        </div>
      )}
      <p className="field-hint">
        Gửi tới DeepInfra: thẻ vai, cấp{useWords && words?.length ? `, ${words.length} từ đang học` : ''} và các câu trong buổi luyện.
      </p>
    </section>
  )
}
