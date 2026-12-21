import { useEffect, useId, useState } from 'react'
import { debriefTask, type Debrief, type Fix, type Outcome } from '../../../ai/kaiwa'
import Button from '../../../ui/Button'
import Icon from '../../../ui/icons'
import { chipWord } from '../feedback'
import { meaningVi } from '../../../ai/wordUse'
import { WORD_RESULT_TEXT, wordResults, type Session, type WordResult } from './Conversation'
import PhraseSaver from './PhraseSaver'
import { BusyLine, ErrorLine, SayButton, useAiRequest } from './shared'

const OUTCOME_TEXT: Record<Outcome, string> = {
  dat: 'Đã xong việc',
  mot_phan: 'Xong một phần',
  chua_dat: 'Chưa xong việc',
}

const OUTCOME_TONE: Record<Outcome, string> = {
  dat: 'chip-success',
  mot_phan: 'chip-info',
  chua_dat: 'chip-warning',
}

/** One line to fix: the hint first, the learner tries, then the better version on request. */
function FixItem({ fix, n, say }: { fix: Fix; n: number; say?: (t: string) => void }) {
  const ids = useId()
  const [shown, setShown] = useState(false)
  const [attempt, setAttempt] = useState('')
  return (
    <li className="kaiwa-fix">
      <p className="practice-sent">
        Câu {fix.turn} bạn nói: <span lang="ja">{fix.said}</span>
      </p>
      <p className="kaiwa-fix-hint">
        <Icon name="assistant" size={16} /> {fix.hintVi}
      </p>
      <label className="visually-hidden" htmlFor={`${ids}-try`}>
        Thử nói lại câu {n}
      </label>
      <textarea
        id={`${ids}-try`}
        className="input input-ja kaiwa-fix-try"
        lang="ja"
        rows={1}
        placeholder="Tự sửa thử ở đây…"
        value={attempt}
        onChange={(e) => setAttempt(e.target.value)}
      />
      {shown ? (
        <div className="kaiwa-fix-answer">
          <p className="practice-fixed-text">
            <span lang="ja">{fix.betterJa}</span> <SayButton text={fix.betterJa} say={say} />
          </p>
          {fix.whyVi && <p>{fix.whyVi}</p>}
        </div>
      ) : (
        <div className="practice-actions">
          <Button onClick={() => setShown(true)}>Xem cách nói hay hơn</Button>
        </div>
      )}
    </li>
  )
}

const RESULT_TONE: Record<WordResult, string> = { nho: 'chip-success', goi_y: 'chip-info', chua: 'chip-muted' }

/**
 * Step 4 of Nhập vai (the post-task): did the task get done, what went well, up to three lines to fix
 * (hint first), the phrases of the situation (saved as cards on request), the words, and another round.
 */
export default function DebriefView({
  session,
  online,
  onAgain,
  onPickOther,
  say,
}: {
  session: Session
  online: boolean
  onAgain: (opts: { focus: string[]; twist: boolean }) => void
  onPickOther: () => void
  say?: (t: string) => void
}) {
  const ids = useId()
  const ai = useAiRequest()
  const [debrief, setDebrief] = useState<Debrief>()
  const { card } = session

  const load = () =>
    ai.run(
      () =>
        debriefTask({
          card,
          level: session.level,
          stepsDone: session.stepsDone,
          exchanges: session.exchanges,
          opening: session.opening,
        }),
      setDebrief,
    )

  useEffect(() => {
    if (online) void load()
    // once, when the debrief opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const results = wordResults(session)
  const focus = debrief ? [...debrief.fixes.map((f) => f.betterJa), ...(debrief.nextVi ? [debrief.nextVi] : [])] : []

  return (
    <section className="practice-panel panel roleplay-summary" aria-labelledby={`${ids}-title`}>
      <h2 className="section-title" id={`${ids}-title`}>
        Tổng kết: {card.title}
      </h2>
      <p>
        Bạn đã nói {session.exchanges.length} câu · xong {session.stepsDone.length}/{card.stepsVi.length} bước.
      </p>
      <ol className="kaiwa-steps kaiwa-progress" aria-label="Các bước">
        {card.stepsVi.map((s, i) => (
          <li key={i} className={session.stepsDone.includes(i + 1) ? 'is-done' : undefined}>
            {session.stepsDone.includes(i + 1) ? <Icon name="check" size={16} /> : <span className="kaiwa-step-dot" aria-hidden="true" />}
            <span>{s}</span>
          </li>
        ))}
      </ol>

      {ai.busy && <BusyLine label="Đang tổng kết buổi luyện…" onStop={ai.stop} />}
      {ai.error && (
        <>
          <ErrorLine error={ai.error} />
          <div className="practice-actions">
            <Button onClick={() => void load()} disabled={!online}>
              Thử tổng kết lại
            </Button>
          </div>
        </>
      )}
      {!online && !debrief && !ai.busy && <p className="practice-offline">Mất kết nối. Kết nối mạng để xem tổng kết chi tiết.</p>}

      {debrief && (
        <>
          <p>
            <span className={`chip ${OUTCOME_TONE[debrief.outcome]}`}>{OUTCOME_TEXT[debrief.outcome]}</span>
          </p>
          {debrief.outcomeVi && <p>{debrief.outcomeVi}</p>}
          {debrief.strengthsVi.length > 0 && (
            <div>
              <p className="field-label">Làm tốt</p>
              <ul className="practice-notes">
                {debrief.strengthsVi.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            </div>
          )}
          {debrief.fixes.length > 0 ? (
            <div>
              <p className="field-label">Tự sửa thử</p>
              <p className="field-hint">Đọc gợi ý, tự nói lại trước, rồi mới xem cách nói hay hơn.</p>
              <ol className="roleplay-points" aria-label="Câu nên sửa">
                {debrief.fixes.map((f, i) => (
                  <FixItem key={f.turn} fix={f} n={i + 1} say={say} />
                ))}
              </ol>
            </div>
          ) : (
            <p>Không có câu nào cần sửa. Thử lại với cấp cao hơn hoặc đổi diễn biến nhé.</p>
          )}
          {debrief.phrases.length > 0 && (
            <div>
              <p className="field-label">Cụm hay của tình huống này</p>
              <ul className="kaiwa-phrase-list" aria-label="Cụm hay">
                {debrief.phrases.map((p, i) => (
                  <li key={i}>
                    <span lang="ja" className="kaiwa-phrase-ja">
                      {p.ja}
                    </span>
                    <SayButton text={p.ja} say={say} />
                    {p.kana && p.kana !== p.ja && (
                      <span lang="ja" className="kaiwa-phrase-kana">
                        {p.kana}
                      </span>
                    )}
                    <span className="kaiwa-phrase-vi">{p.vi}</span>
                  </li>
                ))}
              </ul>
              <PhraseSaver phrases={debrief.phrases} />
            </div>
          )}
          {debrief.nextVi && (
            <p className="kaiwa-next">
              <strong>Lần sau thử:</strong> {debrief.nextVi}
            </p>
          )}
        </>
      )}

      {session.words.length > 0 && (
        <div>
          <p className="field-label">
            Từ đang học: tự nhớ ra {results.filter((r) => r === 'nho').length}/{session.words.length}
          </p>
          <ul className="kaiwa-word-results" aria-label="Từ đang học trong buổi này">
            {session.words.map((n, i) => (
              <li key={n.id}>
                <span className={`chip ${RESULT_TONE[results[i]]}`}>
                  {results[i] !== 'chua' && <Icon name="check" size={14} />}
                  {WORD_RESULT_TEXT[results[i]]}
                </span>{' '}
                <span lang="ja" className="kaiwa-phrase-ja">
                  {chipWord(n.front)}
                </span>{' '}
                <span className="kaiwa-phrase-vi">
                  {meaningVi(n.front, n.back)}
                  {session.missions[i] && ` · ý: ${session.missions[i].ideaVi}`}
                </span>
              </li>
            ))}
          </ul>
          {results.some((r) => r !== 'nho') && (
            <p className="field-hint">Làm lại tình huống này sẽ giao lại các từ bạn chưa tự nhớ ra.</p>
          )}
        </div>
      )}

      <div className="practice-actions">
        <Button variant="primary" onClick={() => onAgain({ focus, twist: false })}>
          Làm lại tình huống này
        </Button>
        <Button onClick={() => onAgain({ focus, twist: true })}>Làm lại, đổi diễn biến</Button>
        <Button onClick={onPickOther}>Tình huống khác</Button>
      </div>
    </section>
  )
}
