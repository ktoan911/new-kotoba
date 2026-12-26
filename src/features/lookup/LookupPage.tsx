import { useEffect, useEffectEvent, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { runTask } from '../../ai/client'
import { useAiReady } from '../../ai/config'
import { dictionaryTask, LOOKUP_MAX, type DictEntry, type DictResult } from '../../ai/tasks'
import { AiError, errorMessage } from '../../ai/types'
import { getDb } from '../../db/db'
import { getMeta, setMeta } from '../../db/settings'
import { useLiveQuery, useSettings } from '../../hooks/useLiveQuery'
import { useHasVoice } from '../../hooks/useHasVoice'
import { useOnline } from '../../hooks/useOnline'
import { buildWordIndex, searchWords, wordBack, type WordIndex } from '../../lib/dict/words'
import { deckPath } from '../../lib/decks'
import { kanjiIn, loadKanjiDict } from '../../lib/kanji/dict'
import { speak } from '../../lib/speech'
import Icon from '../../ui/icons'
import { KanjiList } from '../kanji/KanjiSheet'
import AddWordDialog, { type NewWord } from './AddWordDialog'
import './lookup.css'

/** Mazii's own page for a word (opened in a new tab; nothing is fetched from Mazii). */
export const maziiUrl = (q: string) => `https://mazii.net/vi-VN/search/word/javi/${encodeURIComponent(q)}`

const DEBOUNCE_MS = 200
/** Meta key (synced with the account): the latest searches, newest first. */
export const HISTORY_KEY = 'lookupHistory'
const HISTORY_MAX = 20

type Dict = { status: 'loading' } | { status: 'error' } | { status: 'ready'; index: WordIndex }
type Ai = { status: 'loading'; q: string } | { status: 'done'; q: string; result: DictResult } | { status: 'error'; q: string; message: string }
type Tab = 'tu' | 'han'

const asHistory = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, HISTORY_MAX) : []

function writeHistory(list: string[]): void {
  void setMeta(getDb(), HISTORY_KEY, list).catch(() => {})
}

/** Tra từ, like a dictionary app: one search box, the word in full, related words, its kanji. */
export default function LookupPage() {
  const [params, setParams] = useSearchParams()
  const q0 = (params.get('q') ?? '').trim()
  const [text, setText] = useState(q0)
  const [q, setQ] = useState(q0)
  const [tab, setTab] = useState<Tab>('tu')
  const [dict, setDict] = useState<Dict>({ status: 'loading' })
  const [ai, setAi] = useState<Ai>()
  const [adding, setAdding] = useState<NewWord>()
  const stored = useLiveQuery(() => getMeta<unknown>(getDb(), HISTORY_KEY), [])
  // What this visit searched, ahead of the stored list catching up.
  const [mine, setMine] = useState<string[]>()
  const history = mine ?? asHistory(stored)
  const aiReady = useAiReady()
  const online = useOnline()
  const settings = useSettings()
  const hasVoice = useHasVoice('ja-JP')
  const inputRef = useRef<HTMLInputElement>(null)
  const aiCtrl = useRef<AbortController>(undefined)
  const canAi = aiReady && online

  const remember = (query: string) => {
    if (!query) return
    // From the stored list (it may not be loaded here yet), so no search is lost.
    void (async () => {
      const prev = asHistory(await getMeta<unknown>(getDb(), HISTORY_KEY))
      const next = [query, ...prev.filter((x) => x !== query)].slice(0, HISTORY_MAX)
      setMine(next)
      await setMeta(getDb(), HISTORY_KEY, next)
    })().catch(() => {})
  }

  const askAi = async (query: string) => {
    if (!query || [...query].length > LOOKUP_MAX) return
    aiCtrl.current?.abort()
    const ctrl = new AbortController()
    aiCtrl.current = ctrl
    setAi({ status: 'loading', q: query })
    try {
      const result = await runTask(dictionaryTask(query), { signal: ctrl.signal })
      setAi({ status: 'done', q: query, result })
    } catch (e) {
      if (e instanceof AiError && e.kind === 'aborted') return
      setAi({ status: 'error', q: query, message: errorMessage(e) })
    }
  }

  /** A search the learner made: kept in the history; a word the dictionary lacks goes to the AI by itself. */
  const lookUp = (query: string, index: WordIndex | undefined, ai: boolean) => {
    remember(query)
    if (index && ai && searchWords(index, query, 1).length === 0) void askAi(query)
  }

  // Opened once: the dictionary, then a ?q= in the address counts as searched.
  const [openedWith] = useState(q0)
  const onDictReady = useEffectEvent((index: WordIndex) => {
    if (openedWith) lookUp(openedWith, index, canAi)
  })
  useEffect(() => {
    let live = true
    loadKanjiDict()
      .then((kanji) => {
        if (!live) return
        const index = buildWordIndex(kanji)
        setDict({ status: 'ready', index })
        onDictReady(index)
      })
      .catch(() => live && setDict({ status: 'error' }))
    return () => {
      live = false
    }
  }, [])

  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), DEBOUNCE_MS)
    return () => clearTimeout(t)
  }, [text])
  useEffect(() => {
    if ((params.get('q') ?? '') !== q) setParams(q ? { q } : {}, { replace: true })
  }, [q, params, setParams])
  useEffect(() => () => aiCtrl.current?.abort(), [])

  const notes = useLiveQuery(() => getDb().notes.toArray(), [])
  const decks = useLiveQuery(() => getDb().decks.toArray(), [])
  /** First line of a card's front → its deck, to mark words already in a deck. */
  const owned = useMemo(() => {
    const m = new Map<string, string>()
    for (const n of notes ?? []) m.set(n.front.split('\n')[0].trim(), n.deckId)
    return m
  }, [notes])
  const index = dict.status === 'ready' ? dict.index : undefined
  const words = useMemo(() => (q && index ? searchWords(index, q) : []), [index, q])

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const query = text.trim()
    setQ(query)
    inputRef.current?.blur()
    lookUp(query, index, canAi)
  }
  const open = (query: string) => {
    setText(query)
    setQ(query)
    setTab('tu')
    lookUp(query, index, canAi)
    window.scrollTo?.({ top: 0 })
  }
  const clear = () => {
    setText('')
    setQ('')
    inputRef.current?.focus()
  }

  const say = hasVoice ? (word: string) => speak(word, 'ja-JP', settings?.speechRate ?? 1) : undefined
  const inDeck = (word: string) => {
    const deckId = owned.get(word)
    return deckId && decks ? deckPath(decks, deckId) : undefined
  }
  const add = (e: { word: string; reading: string; meanings: string[] }) => setAdding({ front: e.word, back: wordBack(e) })
  const aiForQ = ai && ai.q === q ? ai : undefined
  const [main, ...related] = words

  return (
    <div className="page lookup-page">
      <div className="lookup-top">
        <h1 className="visually-hidden">Tra từ</h1>
        <form className="lookup-form" role="search" onSubmit={submit}>
          <Icon name="search" />
          <label className="visually-hidden" htmlFor="lookup-q">
            Từ cần tra
          </label>
          <input
            id="lookup-q"
            ref={inputRef}
            className="lookup-input"
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            placeholder="Nhật–Việt, Việt–Nhật: 勉強, べんきょう, học…"
            value={text}
            maxLength={80}
            onChange={(e) => setText(e.target.value)}
            autoFocus={!q0}
          />
          {text && (
            <button type="button" className="lookup-clear" aria-label="Xoá" onClick={clear}>
              <Icon name="close" size={18} />
            </button>
          )}
        </form>
        {q && (
          <div className="lookup-tabs" role="tablist" aria-label="Loại kết quả">
            <button type="button" role="tab" aria-selected={tab === 'tu'} onClick={() => setTab('tu')}>
              Từ vựng
            </button>
            <button type="button" role="tab" aria-selected={tab === 'han'} onClick={() => setTab('han')}>
              Hán tự
            </button>
          </div>
        )}
      </div>

      {!q ? (
        <History
          list={history}
          onOpen={open}
          onClear={() => {
            writeHistory([])
            setMine([])
          }}
        />
      ) : tab === 'han' ? (
        <div className="lookup-kanji-tab" role="tabpanel" aria-label="Hán tự">
          {kanjiIn(q).length > 0 ? <KanjiList key={q} text={q} /> : <p className="lookup-empty">Từ cần tra không có chữ Hán.</p>}
        </div>
      ) : (
        <div className="lookup-results" role="tabpanel" aria-label="Từ vựng">
          {dict.status === 'loading' && (
            <p className="loading" role="status">
              Đang mở từ điển…
            </p>
          )}
          {dict.status === 'error' && <p className="form-error">Không mở được từ điển. Hãy tải lại trang.</p>}

          {main && <Entry entry={main} big inDeck={inDeck(main.word)} onAdd={() => add(main)} onSay={say} />}

          {/* The AI: by itself when the dictionary has nothing, on request otherwise. */}
          {aiForQ?.status === 'loading' ? (
            <p className="loading" role="status">
              Đang tra bằng AI…
            </p>
          ) : aiForQ?.status === 'done' ? (
            <AiEntries result={aiForQ.result} inDeck={inDeck} onAdd={add} onSay={say} />
          ) : (
            dict.status === 'ready' && (
              <div className="lookup-ai-row">
                {aiForQ?.status === 'error' && (
                  <p className="form-error" role="alert">
                    {aiForQ.message}
                  </p>
                )}
                {!main && <p className="lookup-empty">Không có trong từ điển ngoại tuyến.</p>}
                {canAi
                  ? [...q].length <= LOOKUP_MAX && (
                      <button type="button" className="lookup-ai-btn" onClick={() => void askAi(q)}>
                        <Icon name="assistant" size={18} />
                        {main ? 'Nghĩa chi tiết và ví dụ (AI)' : `Tra "${q}" bằng AI`}
                      </button>
                    )
                  : !main && (
                      <p className="lookup-empty">
                        {aiReady ? (
                          'Có mạng thì tra được bằng AI.'
                        ) : (
                          <>
                            Đăng nhập (<Link to="/settings">Cài đặt</Link>) để tra bằng AI.
                          </>
                        )}
                      </p>
                    )}
              </div>
            )
          )}

          {related.length > 0 && (
            <section className="lookup-related" aria-labelledby="lookup-related-h">
              <h2 id="lookup-related-h" className="lookup-h">
                Từ liên quan
              </h2>
              <ul>
                {related.map((w) => (
                  <li key={`${w.word}\t${w.reading}`}>
                    <button type="button" className="lookup-row" onClick={() => open(w.word)}>
                      <span className="lookup-row-word" lang="ja">
                        {w.word}
                      </span>
                      {w.reading && w.reading !== w.word && (
                        <span className="lookup-row-reading" lang="ja">
                          {w.reading}
                        </span>
                      )}
                      <span className="lookup-row-meaning">{w.meanings.join('; ')}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <p className="lookup-mazii">
            <a href={maziiUrl(q)} target="_blank" rel="noreferrer">
              Mở "{q}" trên Mazii
            </a>
          </p>
        </div>
      )}

      {adding && <AddWordDialog word={adding} onClose={() => setAdding(undefined)} />}
    </div>
  )
}

function History({ list, onOpen, onClear }: { list: string[]; onOpen: (q: string) => void; onClear: () => void }) {
  if (list.length === 0) {
    return (
      <p className="lookup-hint">
        Gõ một từ tiếng Nhật (kanji, hiragana, katakana) hoặc nghĩa tiếng Việt, có dấu hay không dấu đều được.
      </p>
    )
  }
  return (
    <section className="lookup-history" aria-labelledby="lookup-history-h">
      <div className="lookup-history-head">
        <h2 id="lookup-history-h" className="lookup-h">
          Tìm gần đây
        </h2>
        <button type="button" className="lookup-link-btn" onClick={onClear}>
          Xoá lịch sử
        </button>
      </div>
      <ul>
        {list.map((x) => (
          <li key={x}>
            <button type="button" className="lookup-row" onClick={() => onOpen(x)}>
              <Icon name="search" size={16} />
              <span className="lookup-row-word" lang="ja">
                {x}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

interface EntryView {
  word: string
  reading: string
  hanViet: string
  meanings: string[]
  kind?: string
  jlpt?: string
  examples?: { ja: string; vi: string }[]
}

function Entry({
  entry: e,
  big,
  inDeck,
  onAdd,
  onSay,
}: {
  entry: EntryView
  big?: boolean
  inDeck?: string
  onAdd: () => void
  onSay?: (word: string) => void
}) {
  return (
    <article className={big ? 'lookup-entry lookup-entry-big' : 'lookup-entry'} aria-label={e.word}>
      <div className="lookup-entry-top">
        <div className="lookup-entry-word">
          {e.reading && e.reading !== e.word && (
            <span className="lookup-reading" lang="ja">
              {e.reading}
            </span>
          )}
          <span className="lookup-word" lang="ja">
            {e.word}
          </span>
        </div>
        <div className="lookup-entry-tools">
          {onSay && (
            <button type="button" className="icon-btn" aria-label={`Đọc ${e.word}`} onClick={() => onSay(e.word)}>
              <Icon name="speaker" />
            </button>
          )}
          <button type="button" className="icon-btn" aria-label={`Thêm ${e.word} vào tập`} title="Thêm vào tập" onClick={onAdd}>
            <Icon name="plus" />
          </button>
        </div>
      </div>
      {(e.hanViet || e.jlpt) && (
        <p className="lookup-hv">
          {e.hanViet && <span>「{e.hanViet}」</span>}
          {e.jlpt && <span className="lookup-tag">{e.jlpt}</span>}
        </p>
      )}
      {inDeck && <p className="lookup-owned">Đã có trong tập "{inDeck}"</p>}
      {e.kind && <p className="lookup-kind">◆ {e.kind}</p>}
      <ol className="lookup-meanings">
        {e.meanings.map((m, i) => (
          <li key={i}>{m}</li>
        ))}
      </ol>
      {e.examples && e.examples.length > 0 && (
        <ul className="lookup-examples">
          {e.examples.map((x, j) => (
            <li key={j}>
              <span lang="ja">{x.ja}</span>
              {x.vi && <span className="lookup-example-vi">{x.vi}</span>}
            </li>
          ))}
        </ul>
      )}
    </article>
  )
}

function AiEntries({
  result,
  inDeck,
  onAdd,
  onSay,
}: {
  result: DictResult
  inDeck: (word: string) => string | undefined
  onAdd: (e: DictEntry) => void
  onSay?: (word: string) => void
}) {
  if (result.entries.length === 0) return <p className="lookup-empty">AI không tìm thấy từ phù hợp.</p>
  return (
    <section className="lookup-ai" aria-label="Kết quả AI">
      {result.entries.map((e, i) => (
        <Entry key={`${e.word}-${i}`} entry={e} big={i === 0} inDeck={inDeck(e.word)} onAdd={() => onAdd(e)} onSay={onSay} />
      ))}
      {result.noteVi && <p className="lookup-note-vi">{result.noteVi}</p>}
      <p className="lookup-ai-hint">Nghĩa và ví dụ do AI soạn, có thể sai.</p>
    </section>
  )
}
