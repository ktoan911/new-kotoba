import { useEffect, useId, useState, type ReactNode } from 'react'
import { loadKanjiDict, lookupKanji, type KanjiEntry } from '../../lib/kanji/dict'
import Button from '../../ui/Button'
import Dialog from '../../ui/Dialog'
import './kanji.css'

interface KanjiSheetProps {
  /** The looked-up text; each distinct kanji in it is listed (at most 12). */
  text: string
  open: boolean
  onClose(): void
}

/** Offline kanji lookup in a modal dialog (a bottom sheet on phones). */
export default function KanjiSheet({ text, open, onClose }: KanjiSheetProps) {
  return (
    <Dialog open={open} title="Tra Hán tự" onClose={onClose}>
      <KanjiList key={text} text={text} />
    </Dialog>
  )
}

type Load = { status: 'loading' } | { status: 'error' } | { status: 'ready'; dict: Map<string, KanjiEntry> }

/** Mounted with each opening of the sheet, so every opening starts from the (memoized) dictionary. */
export function KanjiList({ text }: { text: string }) {
  const [load, setLoad] = useState<Load>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let live = true
    loadKanjiDict().then(
      (dict) => live && setLoad({ status: 'ready', dict }),
      () => live && setLoad({ status: 'error' }),
    )
    return () => {
      live = false
    }
  }, [attempt])

  if (load.status === 'loading') {
    return (
      <p className="loading" role="status">
        Đang tải…
      </p>
    )
  }
  if (load.status === 'error') {
    return (
      <div className="kanji-error">
        <p role="alert">Không tải được dữ liệu Hán tự.</p>
        <Button
          onClick={() => {
            setLoad({ status: 'loading' })
            setAttempt((n) => n + 1)
          }}
        >
          Thử lại
        </Button>
      </div>
    )
  }
  return <KanjiResults results={lookupKanji(text, load.dict)} />
}

function KanjiResults({ results }: { results: ReturnType<typeof lookupKanji> }) {
  const [selected, setSelected] = useState(0)
  const contentId = useId()
  const headingId = `${contentId}-title`
  const result = results[selected]

  if (!result) return <p className="kanji-missing">Không tìm thấy chữ Hán trong đoạn đã chọn.</p>

  const { char, entry } = result
  const level = Number(entry?.level)

  return (
    <div className="kanji-results">
      {results.length > 1 && (
        <div className="kanji-switcher" role="group" aria-label="Chọn chữ Hán">
          {results.map(({ char: option }, index) => (
            <button
              key={option}
              type="button"
              lang="ja"
              aria-controls={contentId}
              aria-pressed={selected === index}
              onClick={() => setSelected(index)}
            >
              {option}
            </button>
          ))}
        </div>
      )}
      <section key={char} id={contentId} className="kanji-content" aria-labelledby={headingId} tabIndex={0}>
        <div className="kanji-overview">
          <h3 id={headingId} className="kanji-char" lang="ja">
            {char}
          </h3>
          {entry ? (
            <div className="kanji-info">
              {entry.han_viet && <p className="kanji-hanviet">{entry.han_viet}</p>}
              <div className="kanji-meta">
                {Number(entry.stroke_count) > 0 && <span>{entry.stroke_count} nét</span>}
                {Number.isInteger(level) && level >= 1 && level <= 5 && <span>JLPT N{level}</span>}
                {entry.source === 'kanjidic2' && <span>KANJIDIC2</span>}
              </div>
            </div>
          ) : (
            <p className="kanji-missing">Chưa có dữ liệu cho chữ này</p>
          )}
        </div>
        {entry && <KanjiInfo entry={entry} />}
      </section>
    </div>
  )
}

/** Mazii wraps some terms in <i>. Recognize only these pairs and keep all other text escaped. */
function formatMeaning(meaning: string) {
  return meaning.split(/<i>([^<]+)<\/i>/g).map((part, index) => (
    index % 2 === 1 ? <i key={index}>{part}</i> : part
  ))
}

function KanjiInfo({ entry }: { entry: KanjiEntry }) {
  const { onyomi, kunyomi, meaning, composition, examples, top_comments } = entry

  return (
    <>
      <Readings label="On" readings={onyomi} />
      <Readings label="Kun" readings={kunyomi} />
      {meaning && (
        <p className="kanji-meanings">
          {entry.source === 'kanjidic2' ? (
            <>
              <strong>Nghĩa tiếng Anh</strong>
              <br />
              <span lang="en">{meaning.replaceAll('\n', ', ')}</span>
            </>
          ) : formatMeaning(meaning)}
        </p>
      )}
      {!!composition?.length && (
        <KanjiDetails label="Cấu tạo" count={composition.length}>
          <ul className="kanji-components" role="list">
            {composition.map(({ kanji, han_viet }, index) => (
              <li key={index}>
                <span lang="ja">{kanji}</span>
                {han_viet && <span>{han_viet}</span>}
              </li>
            ))}
          </ul>
        </KanjiDetails>
      )}
      {!!examples?.length && (
        <KanjiDetails label="Ví dụ" count={examples.length}>
          <ul className="kanji-detail-list" role="list">
            {examples.map(({ word, reading, han_viet, meaning: exampleMeaning }, index) => (
              <li key={index}>
                <div className="kanji-detail-meta">
                  {word && <strong lang="ja">{word}</strong>}
                  {reading && <span lang="ja">{reading}</span>}
                  {han_viet && <span>{han_viet}</span>}
                </div>
                {exampleMeaning && <p>{exampleMeaning}</p>}
              </li>
            ))}
          </ul>
        </KanjiDetails>
      )}
      {!!top_comments?.length && (
        <KanjiDetails label="Bình luận" count={top_comments.length}>
          <ul className="kanji-detail-list" role="list">
            {top_comments.map(({ username, like, dislike, content }, index) => (
              <li key={index}>
                <div className="kanji-detail-meta">
                  {username && <strong>{username}</strong>}
                  {typeof like === 'number' && <span>Thích {like}</span>}
                  {typeof dislike === 'number' && <span>Không thích {dislike}</span>}
                </div>
                {content && <p>{content}</p>}
              </li>
            ))}
          </ul>
        </KanjiDetails>
      )}
    </>
  )
}

function KanjiDetails({ label, count, children }: { label: string; count: number; children: ReactNode }) {
  return (
    <details
      className="kanji-details"
      onToggle={({ currentTarget }) => {
        // A summary at the bottom of a short screen can otherwise open entirely below the fold.
        if (currentTarget.open) currentTarget.scrollIntoView?.({ block: 'nearest' })
      }}
    >
      <summary tabIndex={0}>
        {label} <span className="kanji-detail-count">({count})</span>
      </summary>
      {children}
    </details>
  )
}

function Readings({ label, readings }: { label: string; readings: string | null }) {
  if (!readings) return null
  return (
    <p className="kanji-readings">
      <span className="kanji-readings-label">{label}</span>
      <span className="kanji-reading">
        {readings.split(/(\s+)/).map((part, index) =>
          index % 2 === 1 ? part : <span key={index} lang="ja">{part}</span>,
        )}
      </span>
    </p>
  )
}
