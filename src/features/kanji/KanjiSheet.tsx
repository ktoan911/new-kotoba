import { useEffect, useState } from 'react'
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

/**
 * "Tra Hán tự" (spec §5.5): for each kanji of `text`, the character, its Hán Việt reading in capitals, On,
 * Kun, the English meanings and the stroke count, from the offline KANJIDIC2 file. A modal dialog (a
 * bottom sheet on phones): the card behind cannot be flipped or graded while it is open.
 */
export default function KanjiSheet({ text, open, onClose }: KanjiSheetProps) {
  return (
    <Dialog open={open} title="Tra Hán tự" onClose={onClose}>
      <KanjiList text={text} />
    </Dialog>
  )
}

type Load = { status: 'loading' } | { status: 'error' } | { status: 'ready'; dict: Map<string, KanjiEntry> }

/** Mounted with each opening of the sheet, so every opening starts from the (memoized) dictionary. */
function KanjiList({ text }: { text: string }) {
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
  return (
    <ul className="kanji-list">
      {lookupKanji(text, load.dict).map(({ char, entry }) => (
        <li key={char} className="kanji-item">
          <h3 className="kanji-char" lang="ja">
            {char}
          </h3>
          <div className="kanji-info">{entry ? <KanjiInfo entry={entry} /> : <p className="kanji-missing">Chưa có dữ liệu cho chữ này</p>}</div>
        </li>
      ))}
    </ul>
  )
}

function KanjiInfo({ entry }: { entry: KanjiEntry }) {
  return (
    <>
      {entry.hanViet.length > 0 && <p className="kanji-hanviet">{entry.hanViet.map((r) => r.toLocaleUpperCase('vi')).join(', ')}</p>}
      <Readings label="On" readings={entry.on} />
      <Readings label="Kun" readings={entry.kun} />
      {entry.meanings.length > 0 && (
        <p className="kanji-meanings" lang="en">
          {entry.meanings.join(', ')}
        </p>
      )}
      {entry.strokes > 0 && <p className="kanji-strokes">{entry.strokes} nét</p>}
    </>
  )
}

function Readings({ label, readings }: { label: string; readings: string[] }) {
  if (readings.length === 0) return null
  return (
    <p className="kanji-readings">
      <span className="kanji-readings-label">{label}</span>
      {readings.map((r) => (
        <span key={r} className="kanji-reading" lang="ja">
          {r}
        </span>
      ))}
    </p>
  )
}
