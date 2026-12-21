import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { isVietnamese, KAIWA_TURNS, LINE_MAX, type CoachStatus, type Exchange, type Mission, type Suggestion } from '../../../ai/kaiwa'
import { meaningVi } from '../../../ai/wordUse'
import type { JlptLevel, RoleCard } from '../../../ai/kaiwaScenarios'
import type { Note } from '../../../db/types'
import Button from '../../../ui/Button'
import Icon from '../../../ui/icons'
import { chipWord } from '../feedback'
import { CardFacts } from './RoleCardView'
import { BusyLine, codePoints, ErrorLine, SayButton } from './shared'

export type ChatItem =
  | { kind: 'partner'; ja: string; vi: string; kana: string | null }
  | { kind: 'learner'; line: string; coach: { status: CoachStatus; betterJa: string | null; noteVi: string } | null; usedWords: number[] }
  | { kind: 'help'; asked: string; suggestions: Suggestion[] }

export interface Session {
  card: RoleCard
  level: JlptLevel
  /** the words to recall (never shown before they are used, see `missions`) */
  words: Note[]
  /** per word, in order: the idea to get across, in Vietnamese */
  missions: Mission[]
  /** per word: how much of "Gợi ý từ" the learner opened (0 none, 1 meaning, 2 first kana, 3 the word) */
  wordHints: number[]
  /** 1-based words a help turn ("cách nói") gave away */
  revealed: number[]
  opening: string
  items: ChatItem[]
  exchanges: Exchange[]
  stepsDone: number[]
  finished: boolean
  /** "Gợi ý": what the learner could say next, from the partner's latest turn */
  hints: Suggestion[]
  /** 1 for the first round, 2 for "Làm lại" */
  attempt: number
  retry?: { focus: string[]; twist: boolean }
}

/** 1-based indexes of the session words the learner has used in their own lines. */
export function usedWordSet(session: Pick<Session, 'items'>): Set<number> {
  return new Set(session.items.flatMap((it) => (it.kind === 'learner' ? it.usedWords : [])))
}

export type WordResult = 'nho' | 'goi_y' | 'chua'

/** How each word went: recalled on their own, used after the word itself was shown, or not used. */
export function wordResults(session: Pick<Session, 'items' | 'words' | 'wordHints' | 'revealed'>): WordResult[] {
  const used = usedWordSet(session)
  return session.words.map((_, i) => {
    if (!used.has(i + 1)) return 'chua'
    return (session.wordHints[i] ?? 0) >= 3 || session.revealed.includes(i + 1) ? 'goi_y' : 'nho'
  })
}

export const WORD_RESULT_TEXT: Record<WordResult, string> = { nho: 'tự nhớ ra', goi_y: 'dùng nhờ gợi ý', chua: 'chưa dùng' }

/** The reading's first kana and its length: "bắt đầu bằng 「え」, 3 âm". */
function firstKana(word: string, kana: string | null): string {
  const reading = [...(kana ?? word)]
  return `Bắt đầu bằng 「${reading[0] ?? ''}」${kana ? `, ${reading.length} chữ kana` : ''}`
}

/**
 * "Ý cần nói": what to get across with each word, without the word. A word shows only once the learner has
 * used it; "Gợi ý từ" opens, one step at a time, its meaning, its first kana, then the word itself.
 */
function Missions({ session, onHint }: { session: Session; onHint: (i: number) => void }) {
  const results = wordResults(session)
  const used = usedWordSet(session)
  return (
    <div className="kaiwa-missions">
      <p className="field-label">Ý cần nói bằng từ đang học · đã dùng {used.size}/{session.words.length}</p>
      <ol aria-label="Ý cần nói">
        {session.words.map((n, i) => {
          const m = session.missions[i]
          const level = session.wordHints[i] ?? 0
          const done = used.has(i + 1)
          const word = chipWord(n.front)
          const meaning = meaningVi(n.front, n.back)
          return (
            <li key={n.id} className={done ? 'is-done' : undefined}>
              {done ? <Icon name="check" size={16} /> : <span className="kaiwa-step-dot" aria-hidden="true" />}
              <div className="kaiwa-mission-body">
                <span>{m?.ideaVi ?? 'Dùng một từ bạn đang học.'}</span>
                {done ? (
                  <span className="kaiwa-mission-word">
                    <span lang="ja">{word}</span> · {WORD_RESULT_TEXT[results[i]]}
                  </span>
                ) : (
                  <>
                    {level >= 1 && meaning && <span className="kaiwa-mission-hint">Nghĩa: {meaning}</span>}
                    {level >= 2 && <span className="kaiwa-mission-hint">{firstKana(word, m?.kana ?? null)}</span>}
                    {level >= 3 && (
                      <span className="kaiwa-mission-hint">
                        Từ: <span lang="ja">{word}</span>
                      </span>
                    )}
                    {level < 3 && (
                      <Button variant="ghost" className="bubble-btn" onClick={() => onHint(i)} aria-label={`Gợi ý từ cho ý ${i + 1}`}>
                        Gợi ý từ
                      </Button>
                    )}
                  </>
                )}
              </div>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

export const COACH_TEXT: Record<CoachStatus, string> = {
  tot: 'Tốt',
  tu_nhien_hon: 'Có cách nói tự nhiên hơn',
  nen_sua: 'Nên sửa',
  chua_ro: 'Chưa rõ ý',
}

export const COACH_TONE: Record<CoachStatus, string> = {
  tot: 'chip-success',
  tu_nhien_hon: 'chip-info',
  nen_sua: 'chip-warning',
  chua_ro: 'chip-muted',
}

function PartnerBubble({ name, item, say }: { name: string; item: Extract<ChatItem, { kind: 'partner' }>; say?: (t: string) => void }) {
  return (
    <li className="bubble bubble-character">
      <span className="bubble-name" lang="ja">
        {name}
      </span>
      <p className="bubble-text" lang="ja">
        {item.ja}
      </p>
      <div className="bubble-tools">
        <SayButton text={item.ja} say={say} />
        {item.kana && item.kana !== item.ja && (
          <details className="bubble-more">
            <summary>Cách đọc</summary>
            <p lang="ja">{item.kana}</p>
          </details>
        )}
        {item.vi && (
          <details className="bubble-more">
            <summary>Xem nghĩa</summary>
            <p>{item.vi}</p>
          </details>
        )}
      </div>
    </li>
  )
}

function LearnerBubble({ item, words, say }: { item: Extract<ChatItem, { kind: 'learner' }>; words: Note[]; say?: (t: string) => void }) {
  const c = item.coach
  return (
    <li className="bubble bubble-learner">
      <span className="bubble-name">Bạn</span>
      <p className="bubble-text" lang="ja">
        {item.line}
      </p>
      {item.usedWords.length > 0 && (
        <ul className="target-chips" aria-label="Từ đã dùng">
          {item.usedWords.map((i) => (
            <li key={i} className="chip chip-success">
              <Icon name="check" size={14} />
              <span lang="ja">{chipWord(words[i - 1]?.front ?? '')}</span>
            </li>
          ))}
        </ul>
      )}
      {c && (
        // Folded: the talk goes on; the learner looks when they want (the full review comes at the end).
        <details className="bubble-more bubble-feedback">
          <summary>
            Góp ý · <span className={`chip ${COACH_TONE[c.status]}`}>{COACH_TEXT[c.status]}</span>
          </summary>
          {c.betterJa && (
            <p className="bubble-fix">
              <span lang="ja">{c.betterJa}</span>
              <SayButton text={c.betterJa} say={say} />
            </p>
          )}
          {c.noteVi && <p>{c.noteVi}</p>}
        </details>
      )}
    </li>
  )
}

function HelpBubble({ item, onUse, say }: { item: Extract<ChatItem, { kind: 'help' }>; onUse: (ja: string) => void; say?: (t: string) => void }) {
  return (
    <li className="bubble bubble-help" aria-label="Cách nói">
      <span className="bubble-name">Cách nói</span>
      <p className="kaiwa-help-asked">Bạn muốn nói: “{item.asked}”</p>
      <ul className="kaiwa-suggestions">
        {item.suggestions.map((s, i) => (
          <li key={i}>
            <p lang="ja" className="kaiwa-suggestion-ja">
              {s.ja}
            </p>
            {s.vi && <p className="kaiwa-suggestion-vi">{s.vi}</p>}
            <div className="bubble-tools">
              <Button variant="ghost" className="bubble-btn" onClick={() => onUse(s.ja)}>
                Dùng câu này
              </Button>
              <SayButton text={s.ja} say={say} />
            </div>
          </li>
        ))}
      </ul>
    </li>
  )
}

/** Step 3 of Nhập vai: the talk, with the steps ticking off, hints, help in Vietnamese and Kết thúc. */
export default function Conversation({
  session,
  online,
  busy,
  error,
  onSend,
  onHint,
  onContinue,
  onStop,
  onEnd,
  say,
}: {
  session: Session
  online: boolean
  busy: boolean
  error?: string
  onSend: (line: string) => Promise<boolean>
  /** "Gợi ý từ" on the word at this 0-based index */
  onHint: (index: number) => void
  /** the partner wrapped up with words unused: keep talking to use them */
  onContinue: () => void
  onStop: () => void
  onEnd: () => void
  say?: (t: string) => void
}) {
  const ids = useId()
  const [draft, setDraft] = useState('')
  const [showHints, setShowHints] = useState(false)
  const box = useRef<HTMLTextAreaElement>(null)
  const { card } = session
  const turnsLeft = KAIWA_TURNS - session.exchanges.length
  const over = session.finished || turnsLeft <= 0
  const unused = session.words.length - usedWordSet(session).size

  useEffect(() => {
    box.current?.focus()
  }, [])

  const length = codePoints(draft.trim())
  const tooLong = length > LINE_MAX
  const help = draft.trim() !== '' && isVietnamese(draft)

  const send = async () => {
    const line = draft.trim()
    if (!line || tooLong || busy || !online || over) return
    if (await onSend(line)) {
      setDraft('')
      setShowHints(false)
      box.current?.focus()
    }
  }

  const use = (ja: string) => {
    setDraft(ja)
    setShowHints(false)
    box.current?.focus()
  }

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing) {
      e.preventDefault()
      void send()
    }
  }

  const done = new Set(session.stepsDone)
  return (
    <section className="practice-panel panel" aria-labelledby={`${ids}-title`}>
      <div className="roleplay-head">
        <div>
          <h2 className="section-title" id={`${ids}-title`}>
            {card.title}
            {session.attempt > 1 && <span className="chip chip-info kaiwa-attempt">Lần {session.attempt}</span>}
          </h2>
          <p className="field-hint">Mục tiêu: {card.goalVi}</p>
        </div>
        <Button onClick={onEnd}>{session.exchanges.length > 0 ? 'Kết thúc' : 'Thoát'}</Button>
      </div>
      <details className="kaiwa-card-fold">
        <summary>Xem lại thẻ vai</summary>
        <CardFacts card={card} level={session.level} />
      </details>
      <ol className="kaiwa-steps kaiwa-progress" aria-label="Các bước">
        {card.stepsVi.map((s, i) => (
          <li key={i} className={done.has(i + 1) ? 'is-done' : undefined}>
            {done.has(i + 1) ? <Icon name="check" size={16} /> : <span className="kaiwa-step-dot" aria-hidden="true" />}
            <span>{s}</span>
            {done.has(i + 1) && <span className="visually-hidden"> (đã xong)</span>}
          </li>
        ))}
      </ol>
      {session.words.length > 0 && <Missions session={session} onHint={onHint} />}

      <ol className="chat" aria-label="Hội thoại">
        {session.items.map((item, i) =>
          item.kind === 'partner' ? (
            <PartnerBubble key={i} name={card.partner.name} item={item} say={say} />
          ) : item.kind === 'learner' ? (
            <LearnerBubble key={i} item={item} words={session.words} say={say} />
          ) : (
            <HelpBubble key={i} item={item} onUse={use} say={say} />
          ),
        )}
      </ol>

      {over ? (
        <div className="kaiwa-over" role="status">
          <p>
            {session.finished
              ? unused > 0 && turnsLeft > 0
                ? `Xong việc, nhưng còn ${unused} ý chưa nói bằng từ đang học. Nói tiếp để dùng nốt, hoặc xem tổng kết.`
                : 'Đã xong việc! Xem lại buổi luyện và các câu nên sửa.'
              : 'Đã hết lượt của buổi này.'}
          </p>
          <div className="practice-actions">
            {session.finished && unused > 0 && turnsLeft > 0 && (
              <Button variant="primary" onClick={onContinue}>
                Nói tiếp để dùng nốt
              </Button>
            )}
            <Button variant={session.finished && unused > 0 && turnsLeft > 0 ? 'secondary' : 'primary'} onClick={onEnd}>
              Xem tổng kết
            </Button>
          </div>
        </div>
      ) : (
        <>
          {showHints && session.hints.length > 0 && (
            <ul className="kaiwa-suggestions kaiwa-hints" aria-label="Gợi ý">
              {session.hints.map((s, i) => (
                <li key={i}>
                  <p lang="ja" className="kaiwa-suggestion-ja">
                    {s.ja}
                  </p>
                  {s.vi && <p className="kaiwa-suggestion-vi">{s.vi}</p>}
                  <div className="bubble-tools">
                    <Button variant="ghost" className="bubble-btn" onClick={() => use(s.ja)}>
                      Dùng câu này
                    </Button>
                    <SayButton text={s.ja} say={say} />
                  </div>
                </li>
              ))}
            </ul>
          )}
          <div className="field">
            <label className="field-label" htmlFor={`${ids}-box`}>
              Câu của bạn · còn {turnsLeft} lượt
            </label>
            <textarea
              ref={box}
              id={`${ids}-box`}
              className="input input-ja practice-box"
              lang="ja"
              rows={2}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={onKeyDown}
              aria-invalid={tooLong || undefined}
              aria-describedby={`${ids}-hint`}
            />
            <p className="field-hint" id={`${ids}-hint`}>
              {help
                ? 'Câu có tiếng Việt: mình sẽ chỉ cách nói bằng tiếng Nhật, nhân vật chờ bạn.'
                : 'Bí thì gõ tiếng Việt, mình chỉ cách nói. Ctrl+Enter để gửi.'}
            </p>
            {tooLong && (
              <p className="form-error">
                Câu quá dài ({length}/{LINE_MAX} ký tự).
              </p>
            )}
          </div>
          {!online && (
            <p className="practice-offline" role="status">
              Mất kết nối. Bạn vẫn có thể sửa câu đang gõ.
            </p>
          )}
          <ErrorLine error={error} />
          {busy ? (
            <BusyLine label={help ? 'Đang tìm cách nói…' : 'Nhân vật đang trả lời…'} onStop={onStop} />
          ) : (
            <div className="practice-actions">
              <Button variant="primary" onClick={() => void send()} disabled={!online || length === 0 || tooLong}>
                {help ? 'Hỏi cách nói' : 'Gửi'}
              </Button>
              {session.hints.length > 0 && (
                <Button onClick={() => setShowHints((v) => !v)} aria-expanded={showHints}>
                  <Icon name="assistant" />
                  Gợi ý
                </Button>
              )}
            </div>
          )}
        </>
      )}
    </section>
  )
}
