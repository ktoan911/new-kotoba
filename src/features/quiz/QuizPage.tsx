import { useEffect, useEffectEvent, useId, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { getDb } from '../../db/db'
import { loadQuizWords, recordQuiz, relearn, type QuizSource, type QuizWords } from '../../db/quiz'
import { getMeta, setMeta } from '../../db/settings'
import { useHasVoice } from '../../hooks/useHasVoice'
import { useSettings } from '../../hooks/useLiveQuery'
import {
  AGAIN_MAX,
  askAgain,
  checkTyped,
  makeQuestion,
  pickWords,
  promptMeaning,
  QUIZ_MIN_WORDS,
  quizLevel,
  typedHint,
  type QuizCandidate,
  type QuizItem,
  type QuizOption,
  type QuizQuestion,
  type QuizType,
} from '../../lib/quiz'
import { ACTIVATES, shortcutsBlocked } from '../../lib/shortcuts'
import { japaneseLines, speak } from '../../lib/speech'
import Button, { LinkButton } from '../../ui/Button'
import EmptyState from '../../ui/EmptyState'
import Icon from '../../ui/icons'
import { toast } from '../../ui/toast-store'
import StarButton from '../study/StarButton'
import '../practice/practice.css'
import './quiz.css'

interface Options {
  count: number
  typing: boolean
  listening: boolean
}

const COUNTS = [5, 10, 20]
const DEFAULTS: Options = { count: 10, typing: true, listening: true }
const SOURCES: { value: QuizSource; label: string }[] = [
  { value: 'mix', label: 'Trộn đều' },
  { value: 'recent', label: 'Mới học 7 ngày' },
  { value: 'weak', label: 'Hay quên' },
]

const ASK: Record<QuizType, string> = {
  meaning: 'Từ này nghĩa là gì?',
  reading: 'Từ này đọc là gì?',
  word: 'Từ tiếng Nhật nào có nghĩa này?',
  listen: 'Nghe rồi chọn nghĩa',
  type: 'Gõ từ tiếng Nhật có nghĩa này',
}

function cleanOptions(v: unknown): Options {
  const o = (typeof v === 'object' && v !== null ? v : {}) as Partial<Options>
  return {
    count: COUNTS.includes(o.count as number) ? (o.count as number) : DEFAULTS.count,
    typing: typeof o.typing === 'boolean' ? o.typing : DEFAULTS.typing,
    listening: typeof o.listening === 'boolean' ? o.listening : DEFAULTS.listening,
  }
}

/** One word waiting in the quiz; `tries` counts how often it was missed. */
interface Turn {
  word: QuizCandidate
  tries: number
}

/** What the learner answered; `option` for a choice, `text` for a typed answer, neither for "Không biết". */
interface Answer {
  ok: boolean
  option?: QuizOption
  text?: string
  synonym?: boolean
}

interface Result {
  item: QuizItem
  ok: boolean
}

/** The word, its reading and meaning, as the feedback and the results show them. */
function WordLine({ item }: { item: QuizItem }) {
  return (
    <span className="quiz-word-line">
      <strong lang="ja">{item.word}</strong>
      {item.reading && item.reading !== item.word && <span lang="ja">{item.reading}</span>}
      <span>{item.meaning}</span>
    </span>
  )
}

interface RoundProps {
  words: QuizCandidate[]
  pool: QuizItem[]
  options: Options
  /** false when the missed words are asked once more: the record keeps the first answers */
  record: boolean
  say?: (item: QuizItem) => void
  onDone: (results: Result[]) => void
  onQuit: () => void
}

function Round({ words, pool, options, record, say, onDone, onQuit }: RoundProps) {
  const ask = (turn: Turn, key: number): QuizQuestion | undefined => {
    const q = makeQuestion(turn.word.item, quizLevel(turn.word.item.note.quiz, turn.word.mature), pool, {
      voice: options.listening && say !== undefined,
      typing: options.typing,
    })
    return q && { ...q, key, again: turn.tries > 0 }
  }
  /** The first turn a question can be made of, and what is left after it. */
  const advance = (queue: Turn[], key: number) => {
    for (let i = 0; i < queue.length; i++) {
      const question = ask(queue[i], key)
      if (question) return { turn: queue[i], question, rest: queue.slice(i + 1) }
    }
    return undefined
  }
  const [step, setStep] = useState(() => advance(words.map((word) => ({ word, tries: 0 })), 0))
  const [answer, setAnswer] = useState<Answer>()
  const [results, setResults] = useState<Result[]>([])
  const [text, setText] = useState('')
  const [hint, setHint] = useState(false)
  const nextRef = useRef<HTMLButtonElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const askRef = useRef<HTMLHeadingElement>(null)
  const question = step?.question

  // Each question: the focus goes to the answer box or the question, and a listening one plays.
  const shown = useEffectEvent(() => {
    if (!question) {
      onDone(results)
      return
    }
    if (question.type === 'type') inputRef.current?.focus()
    else askRef.current?.focus()
    if (question.type === 'listen') say?.(question.item)
  })
  const key = question?.key
  useEffect(() => shown(), [key])
  useEffect(() => {
    if (answer) nextRef.current?.focus()
  }, [answer])

  const settle = (a: Answer) => {
    if (!step || answer) return
    setAnswer(a)
    if (options.listening && step.question.type !== 'listen') say?.(step.question.item)
    if (step.question.again) return
    setResults((r) => [...r, { item: step.question.item, ok: a.ok }])
    if (record)
      recordQuiz(getDb(), step.question.item.note.id, a.ok).catch(() => toast.show({ message: 'Không lưu được kết quả câu này.' }))
  }

  const choose = (option: QuizOption) => settle({ ok: option.item.note.id === question?.item.note.id, option })

  const next = () => {
    if (!step || !answer) return
    const { turn, rest } = step
    const queue = !answer.ok && turn.tries < AGAIN_MAX ? askAgain(rest, { ...turn, tries: turn.tries + 1 }) : rest
    setAnswer(undefined)
    setText('')
    setHint(false)
    setStep(advance(queue, step.question.key + 1))
  }

  const onKeyDown = useEffectEvent((e: KeyboardEvent) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.repeat || shortcutsBlocked(e.target)) return
    if (answer) {
      if (e.key !== 'Enter' || (e.target instanceof Element && e.target.closest(ACTIVATES))) return
      e.preventDefault()
      next()
      return
    }
    const option = question?.options[Number(e.key) - 1]
    if (!option) return
    e.preventDefault()
    choose(option)
  })
  useEffect(() => {
    const listener = (e: KeyboardEvent) => onKeyDown(e)
    document.addEventListener('keydown', listener)
    return () => document.removeEventListener('keydown', listener)
  }, [])

  if (!step || !question) return null
  const { item, type } = question
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!text.trim()) return
    const r = checkTyped(text, item, pool)
    settle({ ok: r !== 'wrong', text: text.trim(), synonym: r === 'synonym' })
  }
  const total = words.length
  const answered = results.length

  return (
    <section className="quiz-round" aria-label="Câu hỏi">
      <div className="quiz-top">
        <progress className="quiz-progress" max={total} value={answered} aria-label="Đã trả lời" />
        <span className="quiz-count">
          {question.again ? 'Hỏi lại' : `${Math.min(total, answered + (answer ? 0 : 1))}/${total}`}
        </span>
        <Button variant="ghost" onClick={onQuit}>
          Thoát
        </Button>
      </div>

      <div className="panel quiz-question">
        <h2 ref={askRef} tabIndex={-1} className="quiz-ask">
          {ASK[type]}
        </h2>
        {type === 'listen' ? (
          <Button className="quiz-listen" onClick={() => say?.(item)}>
            <Icon name="speaker" />
            Nghe lại
          </Button>
        ) : type === 'meaning' || type === 'reading' ? (
          <p className="quiz-prompt quiz-prompt-ja" lang="ja">
            {item.word}
          </p>
        ) : (
          <p className="quiz-prompt">{promptMeaning(item)}</p>
        )}
      </div>

      {type === 'type' ? (
        <form className="quiz-type" onSubmit={submit}>
          <input
            ref={inputRef}
            type="text"
            lang="ja"
            value={text}
            onChange={(e) => setText(e.target.value)}
            readOnly={answer !== undefined}
            maxLength={60}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            aria-label="Câu trả lời"
            placeholder="Kana, kanji hoặc romaji"
          />
          {!answer && (
            <Button variant="primary" type="submit" disabled={!text.trim()}>
              Trả lời
            </Button>
          )}
        </form>
      ) : (
        <ol className="quiz-options">
          {question.options.map((o, i) => {
            const right = o.item.note.id === item.note.id
            const mark = !answer ? undefined : right ? 'right' : answer.option === o ? 'wrong' : 'other'
            return (
              <li key={o.item.note.id}>
                <button
                  type="button"
                  className="quiz-option"
                  data-mark={mark}
                  disabled={answer !== undefined}
                  onClick={() => choose(o)}
                >
                  <span className="quiz-option-num" aria-hidden="true">
                    {mark === 'right' ? <Icon name="check" /> : mark === 'wrong' ? <Icon name="close" /> : i + 1}
                  </span>
                  <span lang={type === 'word' || type === 'reading' ? 'ja' : undefined}>{o.text}</span>
                </button>
              </li>
            )
          })}
        </ol>
      )}

      {!answer && (
        <div className="quiz-help">
          {type === 'type' &&
            (hint ? (
              <span role="status">{typedHint(item)}</span>
            ) : (
              <Button variant="ghost" onClick={() => setHint(true)}>
                Gợi ý
              </Button>
            ))}
          <Button variant="ghost" onClick={() => settle({ ok: false })}>
            Không biết
          </Button>
        </div>
      )}

      <div role="status" className="quiz-feedback-live">
        {answer && (
          <div className="panel quiz-feedback" data-ok={answer.ok}>
            <strong className="quiz-verdict">{answer.ok ? 'Đúng rồi' : answer.option || answer.text ? 'Chưa đúng' : 'Đáp án'}</strong>
            <WordLine item={item} />
            {answer.synonym && <span className="quiz-note">Từ bạn gõ cũng có nghĩa này. Từ đang hỏi là từ ở trên.</span>}
            {!answer.ok && answer.option && (
              <span className="quiz-note">
                Bạn chọn: <WordLine item={answer.option.item} />
              </span>
            )}
            {!answer.ok && step.turn.tries < AGAIN_MAX && <span className="quiz-note">Từ này sẽ được hỏi lại trong bài.</span>}
          </div>
        )}
      </div>
      {answer && (
        <Button ref={nextRef} variant="primary" className="btn-lg quiz-next" onClick={next}>
          Tiếp
        </Button>
      )}
    </section>
  )
}

function Results({ results, onRetry, onNew }: { results: Result[]; onRetry: () => void; onNew: () => void }) {
  const right = results.filter((r) => r.ok).length
  const missed = results.filter((r) => !r.ok).map((r) => r.item)
  const [sent, setSent] = useState<'no' | 'busy' | 'yes'>('no')
  const titleRef = useRef<HTMLHeadingElement>(null)
  useEffect(() => titleRef.current?.focus(), [])
  const send = async () => {
    setSent('busy')
    try {
      await relearn(getDb(), missed.map((m) => m.note.id))
      setSent('yes')
    } catch {
      setSent('no')
      toast.show({ message: 'Không đưa được từ vào Học. Hãy thử lại.' })
    }
  }
  return (
    <section className="quiz-results">
      <div className="panel quiz-score">
        <h2 ref={titleRef} tabIndex={-1}>
          Đúng {right}/{results.length} từ
        </h2>
        <p>
          {missed.length === 0
            ? 'Bạn nhớ hết. Lần quiz sau, vào ngày khác, các từ này sẽ được hỏi khó hơn.'
            : 'Sai là lúc trí nhớ được sửa. Các từ dưới đây sẽ được ưu tiên ở lần quiz sau.'}
        </p>
      </div>
      {missed.length > 0 && (
        <>
          <h3 className="quiz-list-title">Từ cần xem lại</h3>
          <ul className="quiz-missed">
            {missed.map((m) => (
              <li key={m.note.id}>
                <WordLine item={m} />
                <StarButton noteId={m.note.id} label={`Gắn sao ${m.word}`} />
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="quiz-actions">
        {missed.length > 0 && (
          <>
            <Button variant="primary" className="btn-lg" onClick={onRetry}>
              Làm lại từ sai
            </Button>
            <Button className="btn-lg" onClick={send} disabled={sent !== 'no'}>
              {sent === 'yes' ? 'Đã đưa vào Học hôm nay' : 'Ôn lại từ sai trong Học'}
            </Button>
          </>
        )}
        <Button variant={missed.length > 0 ? 'secondary' : 'primary'} className="btn-lg" onClick={onNew}>
          Quiz khác
        </Button>
        <LinkButton to="/" className="btn-lg">
          Về Học
        </LinkButton>
      </div>
    </section>
  )
}

type Stage =
  | { name: 'start' }
  | { name: 'round'; id: number; words: QuizCandidate[]; record: boolean }
  | { name: 'results'; results: Result[] }

/** Quiz (`/quiz`), a sub-screen of Học: an optional self-test on learnt words (lib/quiz.ts says why it is so). */
export default function QuizPage() {
  const settings = useSettings()
  const hasVoice = useHasVoice('ja-JP')
  const [data, setData] = useState<QuizWords | 'error'>()
  const [options, setOptions] = useState<Options>()
  const [source, setSource] = useState<QuizSource>('mix')
  const [stage, setStage] = useState<Stage>({ name: 'start' })
  const [loadId, setLoadId] = useState(0)
  const ids = useId()

  useEffect(() => {
    let live = true
    Promise.all([loadQuizWords(getDb()), getMeta<unknown>(getDb(), 'quizOptions')])
      .then(([words, stored]) => {
        if (!live) return
        setData(words)
        setOptions(cleanOptions(stored))
      })
      .catch(() => live && setData('error'))
    return () => {
      live = false
    }
  }, [loadId])

  const change = (patch: Partial<Options>) => {
    const o = { ...(options ?? DEFAULTS), ...patch }
    setOptions(o)
    setMeta(getDb(), 'quizOptions', o).catch(() => toast.show({ message: 'Không lưu được lựa chọn. Hãy thử lại.' }))
  }
  const say =
    hasVoice && settings
      ? (item: QuizItem) => {
          const reading = item.reading?.split(/[・、,;/]/)[0]
          const text = japaneseLines(item.word) || reading
          if (text) speak(text, 'ja-JP', settings.speechRate)
        }
      : undefined
  const toStart = () => {
    setData(undefined)
    setLoadId((n) => n + 1)
    setStage({ name: 'start' })
  }

  let body
  if (data === 'error') {
    body = <EmptyState icon="alert" title="Không đọc được từ đã học" actions={<Button onClick={toStart}>Thử lại</Button>} />
  } else if (!data || !options || !settings) {
    body = (
      <p className="loading" role="status">
        Đang tải…
      </p>
    )
  } else if (stage.name === 'round') {
    body = (
      <Round
        key={stage.id}
        words={stage.words}
        pool={data.pool}
        options={options}
        record={stage.record}
        say={say}
        onDone={(results) => setStage({ name: 'results', results })}
        onQuit={toStart}
      />
    )
  } else if (stage.name === 'results') {
    const { results } = stage
    const missed = new Set(results.filter((r) => !r.ok).map((r) => r.item.note.id))
    body = (
      <Results
        results={results}
        onNew={toStart}
        onRetry={() =>
          setStage({ name: 'round', id: Date.now(), record: false, words: data.words.mix.filter((w) => missed.has(w.item.note.id)) })
        }
      />
    )
  } else if (data.words.mix.length < QUIZ_MIN_WORDS || data.pool.length < QUIZ_MIN_WORDS) {
    body = (
      <EmptyState
        icon="quiz"
        title="Chưa đủ từ để ra quiz"
        body={<p>Quiz chỉ hỏi từ bạn đã học. Hãy học ít nhất {QUIZ_MIN_WORDS} từ rồi quay lại.</p>}
        actions={
          <LinkButton variant="primary" to="/">
            Về Học
          </LinkButton>
        }
      />
    )
  } else {
    const available = data.words[source]
    const count = Math.min(options.count, available.length)
    body = (
      <div className="panel quiz-start">
        <fieldset className="segmented">
          <legend>Hỏi từ nào</legend>
          <div className="segmented-track">
            {SOURCES.map((s) => (
              <label key={s.value} className="segment">
                <input
                  type="radio"
                  name={`${ids}-source`}
                  checked={source === s.value}
                  disabled={data.words[s.value].length === 0}
                  onChange={() => setSource(s.value)}
                />
                {s.label} ({data.words[s.value].length})
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset className="segmented">
          <legend>Số từ mỗi bài</legend>
          <div className="segmented-track">
            {COUNTS.map((n) => (
              <label key={n} className="segment">
                <input type="radio" name={`${ids}-count`} checked={options.count === n} onChange={() => change({ count: n })} />
                {n}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="switch-row">
          <span className="switch-text">
            <span className="switch-label">Câu tự gõ</span>
            <span className="switch-hint">Cho từ đã trả lời đúng nhiều lần. Gõ kana, kanji hoặc romaji.</span>
          </span>
          <input type="checkbox" role="switch" className="switch" checked={options.typing} onChange={(e) => change({ typing: e.target.checked })} />
        </label>
        {hasVoice && (
          <label className="switch-row">
            <span className="switch-text">
              <span className="switch-label">Câu nghe</span>
              <span className="switch-hint">Tắt khi bạn không tiện bật tiếng.</span>
            </span>
            <input
              type="checkbox"
              role="switch"
              className="switch"
              checked={options.listening}
              onChange={(e) => change({ listening: e.target.checked })}
            />
          </label>
        )}
        <Button
          variant="primary"
          className="btn-lg"
          disabled={count === 0}
          onClick={() => setStage({ name: 'round', id: Date.now(), record: true, words: pickWords(available, count) })}
        >
          Bắt đầu {count} từ
        </Button>
      </div>
    )
  }

  return (
    <div className="page practice-page quiz-page">
      {stage.name !== 'round' && (
        <Link className="practice-back" to="/">
          <Icon name="prev" />
          Học
        </Link>
      )}
      <header className={stage.name === 'round' ? 'visually-hidden' : 'page-head'}>
        <div className="page-head-text">
          <h1 className="page-title">Quiz</h1>
          <p className="page-sub">Tự kiểm tra các từ đã học. Không bắt buộc, không đổi lịch ôn.</p>
        </div>
      </header>
      {body}
    </div>
  )
}
