import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, type FocusEvent, type KeyboardEvent } from 'react'
import { defaultRangeExtractor, useVirtualizer, useWindowVirtualizer, type Range } from '@tanstack/react-virtual'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { getDb } from '../../db/db'
import { addNote, deleteNotes, restoreSnapshot, updateNote } from '../../db/notes'
import type { Deck, Note } from '../../db/types'
import { useLiveQuery } from '../../hooks/useLiveQuery'
import { normalizeFace } from '../../lib/flashImport/split'
import Button from '../../ui/Button'
import EmptyState from '../../ui/EmptyState'
import Icon from '../../ui/icons'
import { toast } from '../../ui/toast-store'
import StarButton from '../study/StarButton'
import { scrollRoot } from '../layout/shell'
import SameWordWarning from './SameWordWarning'
import './deck.css'

/**
 * Sửa thẻ (Quizlet-style): every card of one deck as a numbered row with its two faces editable in place,
 * and an empty row at the end to type the next card. A row saves when focus leaves it; Enter on the back
 * saves and moves on, Shift+Enter is a new line.
 */

const numberFormat = new Intl.NumberFormat('vi-VN')
const NEEDS_BOTH = 'Cần cả hai mặt. Thẻ này chưa được lưu.'
const SAVE_FAILED = 'Không lưu được thẻ. Hãy thử lại.'

/** Rows grow with their text: `field-sizing: content` where supported, else one row per line. */
const lineCount = (s: string) => Math.max(1, s.split('\n').length)

/**
 * Enter outside an IME composition and without Shift. Safari ends the composition before the Enter that
 * confirms it (isComposing is then false), but that Enter keeps keyCode 229, "the IME is processing".
 */
const plainEnter = (e: KeyboardEvent) => e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.nativeEvent.keyCode !== 229

const FRONT = '.card-row-front'

interface RowProps {
  deckId: string
  index: number
  /** Absent on the empty row at the end. */
  note?: Note
  onSaved: () => void
  /** The row that holds focus stays rendered while it scrolls out of view; -1 when focus left it. */
  onFocusIndex: (index: number) => void
  /** Puts the caret in the front of row `index`, scrolling it into the rendered range first. */
  focusRow: (index: number) => void
}

const CardRow = memo(function CardRow({ deckId, index, note, onSaved, onFocusIndex, focusRow }: RowProps) {
  const number = index + 1
  const [front, setFront] = useState(note?.front ?? '')
  const [back, setBack] = useState(note?.back ?? '')
  const [error, setError] = useState<string>()
  const row = useRef<HTMLDivElement>(null)
  const draft = note === undefined

  /** Saves the row; true when there is nothing left unsaved. */
  const commit = async (): Promise<boolean> => {
    const f = normalizeFace(front)
    const b = normalizeFace(back)
    if (note && f === note.front && b === note.back) {
      setError(undefined)
      return true
    }
    if (draft && f === '' && b === '') {
      setError(undefined)
      return true
    }
    if (f === '' || b === '') {
      setError(NEEDS_BOTH)
      return false
    }
    try {
      if (note) await updateNote(getDb(), note.id, { front: f, back: b })
      else {
        await addNote(getDb(), deckId, { front: f, back: b })
        setFront('')
        setBack('')
      }
      setError(undefined)
      onSaved()
      return true
    } catch {
      setError(SAVE_FAILED)
      return false
    }
  }

  const onBlur = (e: FocusEvent) => {
    if (row.current?.contains(e.relatedTarget as Node | null)) return
    onFocusIndex(-1)
    void commit()
  }

  const onFrontKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (!plainEnter(e)) return
    e.preventDefault()
    row.current?.querySelector<HTMLTextAreaElement>('.card-row-back')?.focus()
  }

  const onBackKey = async (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (!plainEnter(e)) return
    e.preventDefault()
    if (!(await commit())) return
    // The empty row stays the last one: after adding, its front is ready for the next card.
    if (draft) row.current?.querySelector<HTMLTextAreaElement>(FRONT)?.focus()
    else focusRow(index + 1)
  }

  const remove = async () => {
    if (!note) return
    try {
      const snap = await deleteNotes(getDb(), [note.id])
      toast.show({
        message: `Đã xóa thẻ "${note.front}"`,
        actionLabel: 'Hoàn tác',
        focusAction: true,
        onAction: () => {
          restoreSnapshot(getDb(), snap).catch(() => toast.show({ message: 'Không hoàn tác được. Hãy thử lại.' }))
        },
      })
    } catch {
      toast.show({ message: 'Không xóa được thẻ. Hãy thử lại.' })
    }
  }

  const errorId = `card-row-error-${note?.id ?? 'new'}`
  return (
    <div ref={row} className="card-row" data-draft={draft || undefined} onFocus={() => onFocusIndex(index)} onBlur={onBlur}>
      <div className="card-row-head">
        <span className="card-row-num">{number}</span>
        {note && <StarButton noteId={note.id} label={`Gắn sao thẻ ${number}`} className="card-row-star" />}
        {!draft && (
          <button type="button" className="icon-btn card-row-delete" aria-label={`Xóa thẻ ${number}`} onClick={remove}>
            <Icon name="trash" />
          </button>
        )}
      </div>
      <div className="card-row-faces">
        <label className="card-row-face">
          <textarea
            className="input input-ja card-row-front"
            lang="ja"
            rows={lineCount(front)}
            placeholder={draft ? 'Nhập mặt trước' : undefined}
            value={front}
            onChange={(e) => setFront(e.target.value)}
            onKeyDown={onFrontKey}
            aria-invalid={error === NEEDS_BOTH && normalizeFace(front) === '' ? true : undefined}
            aria-describedby={error ? errorId : undefined}
          />
          <span className="card-row-caption">Mặt trước</span>
        </label>
        <label className="card-row-face">
          <textarea
            className="input card-row-back"
            rows={lineCount(back)}
            placeholder={draft ? 'Nhập mặt sau' : undefined}
            value={back}
            onChange={(e) => setBack(e.target.value)}
            onKeyDown={onBackKey}
            aria-invalid={error === NEEDS_BOTH && normalizeFace(back) === '' ? true : undefined}
            aria-describedby={error ? errorId : undefined}
          />
          <span className="card-row-caption">Mặt sau</span>
        </label>
      </div>
      {(draft ? normalizeFace(front) !== '' : normalizeFace(front) !== note.front) && <SameWordWarning front={front} exceptId={note?.id} />}
      {error && (
        <p id={errorId} className="card-row-error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
},
// The live query hands over new note objects on every change; a row only needs to render again when its
// own note or its number changed.
(a, b) => a.deckId === b.deckId && a.index === b.index && a.note?.id === b.note?.id && a.note?.updatedAt === b.note?.updatedAt)

/** Rows are measured once rendered; this is only the first guess for rows not yet seen. */
const ROW_ESTIMATE = 168

/**
 * Only the rows near the viewport are rendered (TanStack Virtual on the window, or on `#main` in the
 * installed app's shell), so 2,000-card decks stay quick.
 */
function Editor({ deck, notes, startAtNew, onStarted }: { deck: Deck; notes: Note[]; startAtNew: boolean; onStarted: () => void }) {
  // Fixed for the life of the page: the shell is chosen once, before the first render.
  const [root] = useState(scrollRoot)
  const list = useRef<HTMLOListElement>(null)
  const focused = useRef(-1)
  const [margin, setMargin] = useState(0)
  const [saves, setSaves] = useState(0)
  const count = notes.length + 1

  useLayoutEffect(() => {
    if (!list.current) return
    const top = list.current.getBoundingClientRect().top
    setMargin(root ? top - root.getBoundingClientRect().top + root.scrollTop : top + window.scrollY)
  }, [root])

  const keep = useCallback((range: Range) => {
    const shown = defaultRangeExtractor(range)
    const f = focused.current
    if (f >= 0 && f < range.count && !shown.includes(f)) return [...shown, f].sort((x, y) => x - y)
    return shown
  }, [])

  const options = {
    count,
    estimateSize: () => ROW_ESTIMATE,
    overscan: 4,
    scrollMargin: margin,
    getItemKey: (i: number) => notes[i]?.id ?? 'new',
    rangeExtractor: keep,
  }
  // Both hooks always run (hooks may not be conditional); the one for the other scroller does nothing.
  const onWindow = useWindowVirtualizer({ ...options, enabled: !root })
  const onMain = useVirtualizer({ ...options, getScrollElement: () => root, enabled: !!root })
  const virtualizer = root ? onMain : onWindow

  const onSaved = useCallback(() => setSaves((n) => n + 1), [])
  const onFocusIndex = useCallback((i: number) => {
    focused.current = i
  }, [])
  const focusRow = useCallback(
    (i: number) => {
      const find = () => list.current?.querySelector<HTMLTextAreaElement>(`[data-index="${i}"] ${FRONT}`)
      const field = find()
      if (field) {
        field.focus()
        return
      }
      virtualizer.scrollToIndex(i, { align: 'center' })
      requestAnimationFrame(() => requestAnimationFrame(() => find()?.focus()))
    },
    [virtualizer],
  )
  const toNewRow = () => focusRow(notes.length)

  /** The floating button: glide down to the empty row, then put the caret in it. */
  const glideToNewRow = () => {
    const smooth = !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    let done = false
    const arrive = () => {
      if (done) return
      done = true
      focusRow(notes.length)
    }
    const scroller: EventTarget = root ?? window
    scroller.addEventListener('scrollend', arrive, { once: true })
    // Browsers without scrollend, or a page already at the end (no scroll, so no scrollend).
    setTimeout(arrive, smooth ? 900 : 0)
    const to: ScrollToOptions = { top: (root ?? document.documentElement).scrollHeight, behavior: smooth ? 'smooth' : 'auto' }
    if (root) root.scrollTo(to)
    else window.scrollTo(to)
  }

  // Shown until the empty row is in view.
  const scrolled = virtualizer.scrollOffset ?? 0
  const viewport = root ? root.clientHeight : window.innerHeight
  const nearEnd = scrolled + viewport >= margin + virtualizer.getTotalSize() - ROW_ESTIMATE

  // "Thêm thẻ" from Kho từ opens the page at the empty row.
  const jumped = useRef(false)
  useEffect(() => {
    if (!startAtNew || jumped.current) return
    jumped.current = true
    focusRow(notes.length)
    // Once only: a reload stays where the learner was.
    onStarted()
  }, [startAtNew, focusRow, notes.length, onStarted])

  return (
    <div className="page deck-editor">
      <header className="page-head deck-editor-head">
        <Link to={`/decks/${deck.id}`} className="deck-back deck-editor-back">
          <Icon name="prev" />
          {deck.name}
        </Link>
        <div className="page-head-text">
          <h1 className="page-title">Sửa thẻ</h1>
          <p className="page-sub">
            {deck.name} · {numberFormat.format(notes.length)} thẻ
            <span className="deck-editor-saved" role="status">
              {saves > 0 && (
                <>
                  {' · '}
                  <Icon name="check" size={14} />
                  Đã lưu
                </>
              )}
            </span>
          </p>
        </div>
        <div className="page-head-actions">
          <Button className="btn-sm" onClick={toNewRow}>
            <Icon name="plus" />
            Thêm thẻ mới
          </Button>
        </div>
      </header>
      <p className="deck-editor-hint">
        Thẻ tự lưu khi bạn rời khỏi nó. Enter để sang ô tiếp theo, Shift+Enter để xuống dòng trong ô.
      </p>
      <ol
        ref={list}
        className="card-rows"
        style={{ height: virtualizer.getTotalSize() }}
        aria-label={`Các thẻ của tập ${deck.name}`}
      >
        {virtualizer.getVirtualItems().map((item) => {
          const note = notes[item.index]
          return (
            <li
              // A new key after each save brings the row's text back in step with the stored note.
              key={note ? `${note.id}:${note.updatedAt}` : 'new'}
              ref={virtualizer.measureElement}
              data-index={item.index}
              className="card-slot"
              style={{ transform: `translateY(${item.start - virtualizer.options.scrollMargin}px)` }}
              aria-label={note ? `Thẻ ${item.index + 1}` : 'Thẻ mới'}
              aria-posinset={item.index + 1}
              aria-setsize={count}
            >
              <CardRow
                deckId={deck.id}
                index={item.index}
                note={note}
                onSaved={onSaved}
                onFocusIndex={onFocusIndex}
                focusRow={focusRow}
              />
            </li>
          )
        })}
      </ol>
      {!nearEnd && (
        <button type="button" className="deck-editor-fab" onClick={glideToNewRow} aria-label="Xuống cuối để thêm thẻ">
          <Icon name="down" />
          Thêm thẻ
        </button>
      )}
    </div>
  )
}

export default function DeckEditorPage() {
  const { id = '' } = useParams()
  const [params, setParams] = useSearchParams()
  const dropAdd = useCallback(() => setParams({}, { replace: true }), [setParams])
  const deck = useLiveQuery(() => getDb().decks.get(id).then((x) => x ?? null), [id])
  const notes = useLiveQuery(() => getDb().notes.where('deckId').equals(id).sortBy('createdAt'), [id])

  if (deck === undefined || notes === undefined) {
    return (
      <p className="loading" role="status">
        Đang tải…
      </p>
    )
  }
  if (deck === null) {
    return (
      <div className="page">
        <EmptyState icon="decks" title="Không tìm thấy tập" body={<p>Tập này có thể đã bị xóa.</p>} />
      </div>
    )
  }
  return <Editor deck={deck} notes={notes} startAtNew={params.has('add')} onStarted={dropAdd} />
}
