import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { runTask } from '../../ai/client'
import {
  CUSTOM_MAX,
  customScenario,
  ROLEPLAY_TURNS,
  roleplayTask,
  SCENARIOS,
  type Level,
  type RoleplayTurn,
  type Scenario,
} from '../../ai/roleplay'
import { SENTENCE_MAX } from '../../ai/tasks'
import { errorMessage } from '../../ai/types'
import { getDb } from '../../db/db'
import { loadPracticeWords } from '../../db/recentWords'
import type { Note } from '../../db/types'
import { useHasVoice } from '../../hooks/useHasVoice'
import { useSettings } from '../../hooks/useLiveQuery'
import { speak } from '../../lib/speech'
import Button from '../../ui/Button'
import Icon from '../../ui/icons'
import { chipWord, STATUS_TEXT, STATUS_TONE } from './feedback'
import '../../ui/chat.css'

interface Turn extends RoleplayTurn {
  learner: string
}

interface Session {
  scenario: Scenario
  level: Level
  words: Note[]
  opening: string
  openingVi: string
  turns: Turn[]
}

const LEVELS: { value: Level; label: string }[] = [
  { value: 'co_ban', label: 'Cơ bản' },
  { value: 'trung_cap', label: 'Trung cấp' },
]

const codePoints = (s: string) => [...s].length

/** Speaks a Japanese line, when the device has a voice for it. */
function useSay() {
  const settings = useSettings()
  const hasVoice = useHasVoice('ja-JP')
  return hasVoice && settings ? (text: string) => speak(text, 'ja-JP', settings.speechRate) : undefined
}

function CharacterBubble({ name, ja, vi, say }: { name: string; ja: string; vi: string; say?: (t: string) => void }) {
  return (
    <li className="bubble bubble-character">
      <span className="bubble-name">{name}</span>
      <p className="bubble-text" lang="ja">
        {ja}
      </p>
      <div className="bubble-tools">
        {say && (
          <Button variant="ghost" className="bubble-btn" onClick={() => say(ja)}>
            <Icon name="speaker" />
            Nghe
          </Button>
        )}
        {vi && (
          <details className="bubble-more">
            <summary>Xem nghĩa</summary>
            <p>{vi}</p>
          </details>
        )}
      </div>
    </li>
  )
}

function LearnerBubble({ turn, words, say }: { turn: Turn; words: Note[]; say?: (t: string) => void }) {
  const fb = turn.feedback
  return (
    <li className="bubble bubble-learner">
      <span className="bubble-name">Bạn</span>
      <p className="bubble-text" lang="ja">
        {turn.learner}
      </p>
      {turn.usedWords.length > 0 && (
        <ul className="target-chips" aria-label="Từ đã dùng">
          {turn.usedWords.map((i) => (
            <li key={i} className="chip chip-success">
              <Icon name="check" size={14} />
              <span lang="ja">{chipWord(words[i - 1]?.front ?? '')}</span>
            </li>
          ))}
        </ul>
      )}
      {fb && (
        <details className="bubble-more bubble-feedback" open={fb.status === 'can_sua' || undefined}>
          <summary>
            Góp ý cho câu trên · <span className={`chip ${STATUS_TONE[fb.status]}`}>{STATUS_TEXT[fb.status]}</span>
          </summary>
          {fb.correctedJa && (
            <p className="bubble-fix">
              <span lang="ja">{fb.correctedJa}</span>
              {say && (
                <Button variant="ghost" className="bubble-btn" onClick={() => say(fb.correctedJa!)}>
                  <Icon name="speaker" />
                  Nghe
                </Button>
              )}
            </p>
          )}
          {fb.noteVi && <p>{fb.noteVi}</p>}
        </details>
      )}
    </li>
  )
}

/** End of a session, built on the device: words used, up to 3 points to try again, what next. */
function Summary({ session, onAgain, onChange }: { session: Session; onAgain: () => void; onChange: () => void }) {
  const used = new Set(session.turns.flatMap((t) => t.usedWords))
  const points = session.turns
    .filter((t) => t.feedback && t.feedback.status !== 'dung')
    .sort((a, b) => Number(b.feedback!.status === 'can_sua') - Number(a.feedback!.status === 'can_sua'))
    .slice(0, 3)
  return (
    <section className="roleplay-summary" aria-label="Tổng kết">
      <h3 className="roleplay-summary-title">Tổng kết</h3>
      <p>Bạn đã nói {session.turns.length} câu.</p>
      {session.words.length > 0 && (
        <ul className="target-chips" aria-label="Từ đang học trong buổi này">
          {session.words.map((n, i) => (
            <li key={n.id} className={used.has(i + 1) ? 'chip chip-success' : 'chip chip-muted'}>
              {used.has(i + 1) && <Icon name="check" size={14} />}
              <span lang="ja">{chipWord(n.front)}</span> {used.has(i + 1) ? 'đã dùng' : 'chưa dùng'}
            </li>
          ))}
        </ul>
      )}
      {points.length > 0 ? (
        <>
          <p className="field-label">Thử nói lại</p>
          <ol className="roleplay-points">
            {points.map((t, i) => (
              <li key={i}>
                <p className="practice-sent">
                  Bạn nói: <span lang="ja">{t.learner}</span>
                </p>
                {t.feedback!.correctedJa && (
                  <p className="practice-fixed-text" lang="ja">
                    {t.feedback!.correctedJa}
                  </p>
                )}
                {t.feedback!.noteVi && <p>{t.feedback!.noteVi}</p>}
              </li>
            ))}
          </ol>
        </>
      ) : (
        <p>Không có lỗi nào cần sửa. Thử một tình huống khác hoặc cấp Trung cấp nhé.</p>
      )}
      <div className="practice-actions">
        <Button variant="primary" onClick={onAgain}>
          Luyện lại tình huống này
        </Button>
        <Button onClick={onChange}>Đổi tình huống</Button>
      </div>
    </section>
  )
}

/** Nhập vai: pick a situation and level, chat with the character up to 8 sentences, then a summary. */
export default function RoleplayPractice({ online }: { online: boolean }) {
  const ids = useId()
  const say = useSay()
  const [words, setWords] = useState<Note[]>()
  const [scenarioId, setScenarioId] = useState(SCENARIOS[0].id)
  const [custom, setCustom] = useState('')
  const [level, setLevel] = useState<Level>('co_ban')
  const [useWords, setUseWords] = useState(true)
  const [session, setSession] = useState<Session>()
  const [ended, setEnded] = useState(false)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const ctrl = useRef<AbortController>(undefined)
  const box = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    let live = true
    loadPracticeWords(getDb())
      .then((ws) => live && setWords(ws))
      .catch(() => live && setWords([]))
    return () => {
      live = false
    }
  }, [])
  // Leaving the screen drops a request in flight; its reply is never shown.
  useEffect(() => () => ctrl.current?.abort(), [])

  /** Runs one request; the reply is applied only if it was not stopped. */
  const request = async (task: () => ReturnType<typeof roleplayTask>, apply: (t: RoleplayTurn) => void) => {
    let spec
    try {
      spec = task()
    } catch (e) {
      setError(errorMessage(e))
      return
    }
    const c = new AbortController()
    ctrl.current = c
    setBusy(true)
    setError(undefined)
    try {
      const turn = await runTask(spec, { signal: c.signal })
      if (!c.signal.aborted) apply(turn)
    } catch (e) {
      if (!c.signal.aborted) setError(errorMessage(e))
    } finally {
      if (ctrl.current === c) {
        ctrl.current = undefined
        setBusy(false)
      }
    }
  }

  const start = (scenario: Scenario, lvl: Level, sessionWords: Note[]) =>
    request(
      () => roleplayTask({ scenario, level: lvl, words: sessionWords, history: [] }),
      (t) => {
        setSession({ scenario, level: lvl, words: sessionWords, opening: t.replyJa, openingVi: t.meaningVi, turns: [] })
        setEnded(false)
        setDraft('')
        setTimeout(() => box.current?.focus(), 0)
      },
    )

  const begin = () => {
    let scenario: Scenario
    try {
      scenario = scenarioId === 'custom' ? customScenario(custom) : SCENARIOS.find((s) => s.id === scenarioId)!
    } catch {
      setError(`Hãy ghi tình huống (tối đa ${CUSTOM_MAX} ký tự).`)
      return
    }
    void start(scenario, level, useWords ? (words ?? []) : [])
  }

  const send = () => {
    if (!session || busy || !online) return
    const sentence = draft.trim()
    if (!sentence || codePoints(sentence) > SENTENCE_MAX) return
    void request(
      () =>
        roleplayTask({
          scenario: session.scenario,
          level: session.level,
          words: session.words.map((n) => ({ front: n.front, back: n.back })),
          opening: session.opening,
          history: session.turns.map((t) => ({ learner: t.learner, reply: t.replyJa })),
          sentence,
        }),
      (t) => {
        const turns = [...session.turns, { ...t, learner: sentence }]
        setSession({ ...session, turns })
        setDraft('')
        if (turns.length >= ROLEPLAY_TURNS) setEnded(true)
        else setTimeout(() => box.current?.focus(), 0)
      },
    )
  }

  const stop = () => {
    ctrl.current?.abort()
    ctrl.current = undefined
    setBusy(false)
  }

  const finish = () => {
    stop()
    if (session && session.turns.length > 0) setEnded(true)
    else setSession(undefined)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing) {
      e.preventDefault()
      send()
    }
  }

  const errorLine = error && (
    <p className="form-error" role="alert">
      {error}
    </p>
  )
  const busyLine = busy && (
    <div className="practice-actions">
      <span className="practice-busy" role="status">
        Đang trả lời…
      </span>
      <Button onClick={stop}>Dừng</Button>
    </div>
  )

  if (!session) {
    return (
      <section className="practice-panel panel" aria-labelledby={`${ids}-title`}>
        <h2 className="section-title" id={`${ids}-title`}>
          <span className="section-icon">
            <Icon name="chat" />
          </span>
          Nhập vai
        </h2>
        <fieldset className="choices">
          <legend className="field-label">Tình huống</legend>
          {SCENARIOS.map((s) => (
            <label key={s.id} className="choice">
              <input type="radio" name={`${ids}-scn`} checked={scenarioId === s.id} onChange={() => setScenarioId(s.id)} />
              <span>
                {s.title} <span className="choice-note">· bạn là {s.learnerRole}, {s.goal}</span>
              </span>
            </label>
          ))}
          <label className="choice">
            <input type="radio" name={`${ids}-scn`} checked={scenarioId === 'custom'} onChange={() => setScenarioId('custom')} />
            <span>Tự nhập tình huống</span>
          </label>
          {scenarioId === 'custom' && (
            <input
              className="input roleplay-custom"
              aria-label="Tình huống tự nhập"
              placeholder="phỏng vấn xin việc làm thêm"
              maxLength={CUSTOM_MAX}
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
            />
          )}
        </fieldset>
        <fieldset className="segmented">
          <legend className="field-label">Tiếng Nhật</legend>
          <div className="segmented-track">
            {LEVELS.map((l) => (
              <label key={l.value} className="segment">
                <input type="radio" name={`${ids}-lvl`} checked={level === l.value} onChange={() => setLevel(l.value)} />
                {l.label}
              </label>
            ))}
          </div>
        </fieldset>
        {words && words.length > 0 && (
          <div>
            <label className="switch-row">
              <span className="switch-text">
                <span className="switch-label">Dùng từ đang học</span>
                <span className="switch-hint">Nhân vật lồng các từ này vào hội thoại để bạn dùng lại.</span>
              </span>
              <input type="checkbox" role="switch" className="switch" checked={useWords} onChange={(e) => setUseWords(e.target.checked)} />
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
        {!online && <p className="practice-offline">Mất kết nối. Kết nối mạng để bắt đầu.</p>}
        {errorLine}
        {busyLine || (
          <div className="practice-actions">
            <Button variant="primary" onClick={begin} disabled={!online || words === undefined}>
              Bắt đầu
            </Button>
          </div>
        )}
        <p className="field-hint">
          Gửi tới DeepInfra: tình huống, cấp độ{useWords && words?.length ? `, ${words.length} thẻ` : ''} và các câu trong buổi luyện.
        </p>
      </section>
    )
  }

  const { scenario } = session
  const length = codePoints(draft.trim())
  const tooLong = length > SENTENCE_MAX
  return (
    <section className="practice-panel panel" aria-labelledby={`${ids}-title`}>
      <div className="roleplay-head">
        <div>
          <h2 className="section-title" id={`${ids}-title`}>
            {scenario.title}
          </h2>
          <p className="field-hint">
            Bạn là {scenario.learnerRole} · Mục tiêu: {scenario.goal}
          </p>
        </div>
        {!ended && <Button onClick={finish}>Kết thúc</Button>}
      </div>
      <ol className="chat" aria-label="Hội thoại">
        <CharacterBubble name={scenario.characterRole} ja={session.opening} vi={session.openingVi} say={say} />
        {session.turns.map((t, i) => [
          <LearnerBubble key={`l${i}`} turn={t} words={session.words} say={say} />,
          <CharacterBubble key={`c${i}`} name={scenario.characterRole} ja={t.replyJa} vi={t.meaningVi} say={say} />,
        ])}
      </ol>
      {ended ? (
        <Summary
          session={session}
          onAgain={() => void start(session.scenario, session.level, session.words)}
          onChange={() => {
            setSession(undefined)
            setEnded(false)
          }}
        />
      ) : (
        <>
          <div className="field">
            <label className="field-label" htmlFor={`${ids}-box`}>
              Câu tiếng Nhật của bạn · {session.turns.length + 1}/{ROLEPLAY_TURNS}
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
            />
            {tooLong && <p className="form-error">Câu quá dài ({length}/{SENTENCE_MAX} ký tự).</p>}
          </div>
          {!online && (
            <p className="practice-offline" role="status">
              Mất kết nối. Bạn vẫn có thể sửa câu đang gõ.
            </p>
          )}
          {errorLine}
          {busyLine || (
            <div className="practice-actions">
              <Button variant="primary" onClick={send} disabled={!online || length === 0 || tooLong}>
                Gửi
              </Button>
              <span className="field-hint">Ctrl+Enter để gửi</span>
            </div>
          )}
        </>
      )}
      {ended && errorLine}
      {ended && busyLine}
    </section>
  )
}
