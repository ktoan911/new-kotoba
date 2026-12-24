import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { runTask } from '../../ai/client'
import { useAiReady } from '../../ai/config'
import { dictionaryTask, LOOKUP_MAX, type DictEntry, type DictResult } from '../../ai/tasks'
import { AiError, errorMessage } from '../../ai/types'
import { toHiragana } from '../../ai/wordUse'
import { getDb } from '../../db/db'
import { useLiveQuery, useSettings } from '../../hooks/useLiveQuery'
import { useHasVoice } from '../../hooks/useHasVoice'
import { useOnline } from '../../hooks/useOnline'
import { buildWordIndex, foldVi, searchWords, wordBack, type WordEntry, type WordIndex } from '../../lib/dict/words'
import { deckPath } from '../../lib/decks'
import { kanjiIn, loadKanjiDict, type KanjiEntry } from '../../lib/kanji/dict'
import { speak } from '../../lib/speech'
import type { Note } from '../../db/types'
import Button from '../../ui/Button'
import Icon from '../../ui/icons'
import KanjiSheet from '../kanji/KanjiSheet'
import AddWordDialog, { type NewWord } from './AddWordDialog'
import './lookup.css'

/** Mazii's own page for a word (opened in a new tab; nothing is fetched from Mazii). */
export const maziiUrl = (q: string) => `https://mazii.net/vi-VN/search/word/javi/${encodeURIComponent(q)}`

const NOTES_MAX = 10
const DEBOUNCE_MS = 200

type Dict = { status: 'loading' } | { status: 'error' } | { status: 'ready'; index: WordIndex; kanji: Map<string, KanjiEntry> }
type Ai = { status: 'idle' } | { status: 'loading'; q: string } | { status: 'done'; q: string; result: DictResult } | { status: 'error'; q: string; message: string }

/** Your own cards that contain the query (front or back; kana and Vietnamese marks optional). */
function matchNotes(notes: Note[], q: string): Note[] {
  const kana = toHiragana(q)
  const folded = foldVi(q)
  const hits: { n: Note; score: number }[] = []
  for (const n of notes) {
    const front = toHiragana(n.front)
    const back = n.back
    if (front === kana || n.front.split('\n')[0].trim() === q) hits.push({ n, score: 0 })
    else if (front.includes(kana) || toHiragana(back).includes(kana)) hits.push({ n, score: 1 })
    else if (foldVi(back).includes(folded)) hits.push({ n, score: 2 })
  }
  return hits
    .sort((a, b) => a.score - b.score || a.n.front.length - b.n.front.length)
    .slice(0, NOTES_MAX)
    .map((h) => h.n)
}

/** Tra từ: your cards, the Mazii words of the kanji dictionary (offline), the kanji, the AI, and Mazii's site. */
export default function LookupPage() {
  const [params, setParams] = useSearchParams()
  const q0 = params.get('q') ?? ''
  const [text, setText] = useState(q0)
  const [q, setQ] = useState(q0.trim())
  const [dict, setDict] = useState<Dict>({ status: 'loading' })
  const [ai, setAi] = useState<Ai>({ status: 'idle' })
  const [adding, setAdding] = useState<NewWord>()
  const [kanjiText, setKanjiText] = useState<string>()
  const aiReady = useAiReady()
  const online = useOnline()
  const settings = useSettings()
  const hasVoice = useHasVoice('ja-JP')
  const inputRef = useRef<HTMLInputElement>(null)
  const aiCtrl = useRef<AbortController>(undefined)

  useEffect(() => {
    let live = true
    loadKanjiDict()
      .then((kanji) => live && setDict({ status: 'ready', index: buildWordIndex(kanji), kanji }))
      .catch(() => live && setDict({ status: 'error' }))
    return () => {
      live = false
    }
  }, [])

  // The query follows the typing (a little later) and the address (?q=).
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
  const noteHits = useMemo(() => (q && notes ? matchNotes(notes, q) : []), [notes, q])
  const words = useMemo(() => (q && dict.status === 'ready' ? searchWords(dict.index, q) : []), [dict, q])
  const kanji = useMemo(() => (dict.status === 'ready' ? kanjiIn(q).slice(0, 8).map((c) => ({ c, e: dict.kanji.get(c) })) : []), [dict, q])

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setQ(text.trim())
    inputRef.current?.blur()
  }

  const askAi = async () => {
    const query = q
    if (!query) return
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

  const say = (word: string) => speak(word, 'ja-JP', settings?.speechRate ?? 1)
  const aiForQ = ai.status !== 'idle' && ai.q === q ? ai : undefined
  const tooLong = [...q].length > LOOKUP_MAX

  return (
    <div className="page lookup-page">
      <header className="page-head">
        <div className="page-head-text">
          <h1 className="page-title">Tra từ</h1>
          <p className="page-sub">Gõ từ tiếng Nhật (kanji, kana) hoặc nghĩa tiếng Việt.</p>
        </div>
      </header>

      <form className="lookup-form" role="search" onSubmit={submit}>
        <label className="visually-hidden" htmlFor="lookup-q">
          Từ cần tra
        </label>
        <input
          id="lookup-q"
          ref={inputRef}
          className="input lookup-input"
          type="search"
          lang="ja"
          enterKeyHint="search"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          placeholder="例: 勉強, べんきょう, học"
          value={text}
          maxLength={80}
          onChange={(e) => setText(e.target.value)}
          autoFocus={!q0}
        />
        <Button type="submit" variant="primary">
          <Icon name="search" />
          Tra
        </Button>
      </form>

      {q && (
        <div className="lookup-results">
          {noteHits.length > 0 && (
            <section className="panel" aria-labelledby="lookup-mine">
              <h2 id="lookup-mine" className="lookup-h">
                Trong thẻ của bạn
              </h2>
              <ul className="lookup-list">
                {noteHits.map((n) => (
                  <li key={n.id} className="lookup-note">
                    <Link to={`/notes/${n.id}`}>
                      <span className="lookup-word" lang="ja">
                        {n.front.split('\n')[0]}
                      </span>
                      <span className="lookup-meaning">{n.back.split('\n')[0]}</span>
                      {decks && <span className="lookup-deck">{deckPath(decks, n.deckId)}</span>}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="panel" aria-labelledby="lookup-dict">
            <h2 id="lookup-dict" className="lookup-h">
              Từ điển <span className="lookup-h-note">Mazii · không cần mạng</span>
            </h2>
            {dict.status === 'loading' ? (
              <p className="loading" role="status">
                Đang mở từ điển…
              </p>
            ) : dict.status === 'error' ? (
              <p className="form-error">Không mở được từ điển. Hãy tải lại trang.</p>
            ) : words.length === 0 ? (
              <p className="lookup-empty">Không có trong từ điển ngoại tuyến{aiReady ? ': thử tra bằng AI bên dưới.' : '.'}</p>
            ) : (
              <ul className="lookup-list">
                {words.map((w) => (
                  <WordItem
                    key={`${w.word}\t${w.reading}`}
                    w={w}
                    onAdd={() => setAdding({ front: w.word, back: wordBack(w) })}
                    onSay={hasVoice ? () => say(w.word) : undefined}
                  />
                ))}
              </ul>
            )}
          </section>

          {kanji.length > 0 && (
            <section className="panel" aria-labelledby="lookup-kanji">
              <h2 id="lookup-kanji" className="lookup-h">
                Hán tự
              </h2>
              <ul className="lookup-kanji">
                {kanji.map(({ c, e }) => (
                  <li key={c}>
                    <button type="button" className="lookup-kanji-btn" onClick={() => setKanjiText(c)}>
                      <span className="lookup-kanji-char" lang="ja">
                        {c}
                      </span>
                      <span className="lookup-kanji-hv">{e?.han_viet?.split(/[,、]/)[0] ?? '—'}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="panel" aria-labelledby="lookup-ai">
            <h2 id="lookup-ai" className="lookup-h">
              Tra bằng AI <span className="lookup-h-note">nghĩa tiếng Việt, ví dụ</span>
            </h2>
            {!aiReady ? (
              <p className="lookup-empty">
                Cần đăng nhập để dùng AI (<Link to="/settings">Cài đặt</Link>).
              </p>
            ) : !online ? (
              <p className="lookup-empty">Đang không có mạng.</p>
            ) : tooLong ? (
              <p className="lookup-empty">Từ cần tra dài quá (tối đa {LOOKUP_MAX} ký tự).</p>
            ) : aiForQ?.status === 'loading' ? (
              <p className="loading" role="status">
                AI đang tra…
              </p>
            ) : aiForQ?.status === 'done' ? (
              <AiResult result={aiForQ.result} onAdd={(e) => setAdding({ front: e.word, back: wordBack(e) })} onSay={hasVoice ? say : undefined} />
            ) : (
              <>
                {aiForQ?.status === 'error' && (
                  <p className="form-error" role="alert">
                    {aiForQ.message}
                  </p>
                )}
                <Button onClick={askAi}>
                  <Icon name="assistant" />
                  Tra "{q}" bằng AI
                </Button>
              </>
            )}
          </section>

          <p className="lookup-mazii">
            <a href={maziiUrl(q)} target="_blank" rel="noreferrer">
              Xem "{q}" trên Mazii
            </a>{' '}
            (mở trang mazii.net, cần mạng)
          </p>
        </div>
      )}

      {adding && <AddWordDialog word={adding} onClose={() => setAdding(undefined)} />}
      <KanjiSheet text={kanjiText ?? ''} open={kanjiText !== undefined} onClose={() => setKanjiText(undefined)} />
    </div>
  )
}

function WordItem({ w, onAdd, onSay }: { w: WordEntry; onAdd: () => void; onSay?: () => void }) {
  return (
    <li className="lookup-entry">
      <div className="lookup-entry-head">
        <span className="lookup-word" lang="ja">
          {w.word}
        </span>
        {w.reading && w.reading !== w.word && (
          <span className="lookup-reading" lang="ja">
            {w.reading}
          </span>
        )}
        {w.hanViet && <span className="lookup-hv">{w.hanViet}</span>}
      </div>
      <p className="lookup-meaning">{w.meanings.join('; ')}</p>
      <div className="lookup-actions">
        {onSay && (
          <button type="button" className="icon-btn" aria-label={`Đọc ${w.word}`} onClick={onSay}>
            <Icon name="speaker" />
          </button>
        )}
        <Button className="btn-sm" onClick={onAdd}>
          <Icon name="plus" />
          Thêm vào tập
        </Button>
      </div>
    </li>
  )
}

function AiResult({ result, onAdd, onSay }: { result: DictResult; onAdd: (e: DictEntry) => void; onSay?: (word: string) => void }) {
  if (result.entries.length === 0) return <p className="lookup-empty">AI không tìm thấy từ phù hợp.</p>
  return (
    <>
      <ul className="lookup-list">
        {result.entries.map((e, i) => (
          <li key={`${e.word}-${i}`} className="lookup-entry">
            <div className="lookup-entry-head">
              <span className="lookup-word" lang="ja">
                {e.word}
              </span>
              {e.reading && e.reading !== e.word && (
                <span className="lookup-reading" lang="ja">
                  {e.reading}
                </span>
              )}
              {e.hanViet && <span className="lookup-hv">{e.hanViet}</span>}
              {e.jlpt && <span className="lookup-tag">{e.jlpt}</span>}
            </div>
            {e.kind && <p className="lookup-kind">{e.kind}</p>}
            <p className="lookup-meaning">{e.meanings.join('; ')}</p>
            {e.examples.length > 0 && (
              <ul className="lookup-examples">
                {e.examples.map((x, j) => (
                  <li key={j}>
                    <span lang="ja">{x.ja}</span>
                    {x.vi && <span className="lookup-example-vi">{x.vi}</span>}
                  </li>
                ))}
              </ul>
            )}
            <div className="lookup-actions">
              {onSay && (
                <button type="button" className="icon-btn" aria-label={`Đọc ${e.word}`} onClick={() => onSay(e.word)}>
                  <Icon name="speaker" />
                </button>
              )}
              <Button className="btn-sm" onClick={() => onAdd(e)}>
                <Icon name="plus" />
                Thêm vào tập
              </Button>
            </div>
          </li>
        ))}
      </ul>
      {result.noteVi && <p className="lookup-note-vi">{result.noteVi}</p>}
      <p className="lookup-ai-hint">Nội dung do AI soạn, có thể sai: hãy đối chiếu khi cần.</p>
    </>
  )
}
