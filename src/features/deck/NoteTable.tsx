import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { Link } from 'react-router-dom'
import { useVirtualizer } from '@tanstack/react-virtual'
import { getDb } from '../../db/db'
import type { Card, Note } from '../../db/types'
import { useLiveQuery } from '../../hooks/useLiveQuery'
import { LEECH_LAPSES, noteStatus, STATUS_LABELS, type NoteStatus } from '../../lib/stats'
import EmptyState from '../../ui/EmptyState'
import Icon from '../../ui/icons'
import BulkBar from './BulkBar'
import type { DeckOption } from './deckActions'
import { formatDate, normalizeVietnamese } from '../../lib/format'
import NoteFilters, { NO_FILTERS, type Filters } from './NoteFilters'

interface NoteTableProps {
  /** The deck being shown. */
  deckId: string
  /** Decks whose words the table lists (the deck and the subdecks Học studies). */
  deckIds: string[]
  /** Every deck, for "Chuyển tập" and the "Tập" column. */
  decks: DeckOption[]
}

interface Row {
  note: Note
  /** Path of the note's deck. */
  deck: string
  status: NoteStatus
  /** Due of the card once it is being studied; undefined while New, or when suspended. */
  next?: number
  /** The card has `lapses ≥ LEECH_LAPSES`: "Hay quên" (TK §7.6). */
  leech: boolean
  /** Front and back, lower-cased. */
  text: string
  /** Front and back, lower-cased without Vietnamese accents. */
  folded: string
}

type SortKey = 'front' | 'back' | 'deck' | 'status' | 'next'
interface Sort {
  /** `created` = the order words were added, until a column header is clicked. */
  key: SortKey | 'created'
  dir: 1 | -1
}

const COLUMNS: { key: SortKey; label: string }[] = [
  { key: 'front', label: 'Mặt trước' },
  { key: 'back', label: 'Mặt sau' },
  { key: 'deck', label: 'Tập' },
  { key: 'status', label: 'Trạng thái' },
  { key: 'next', label: 'Lần ôn tới' },
]

const SEARCH_DEBOUNCE_MS = 150
/** Row heights; the CSS gives rows the same fixed height (one line on wide screens, two on phones). */
const ROW_HEIGHT_WIDE = 56
const ROW_HEIGHT_NARROW = 76
/** On phones a leech row has a third line for the "Hay quên" marker. */
const LEECH_EXTRA_NARROW = 32

const ja = new Intl.Collator('ja')
const vi = new Intl.Collator('vi', { sensitivity: 'base', numeric: true })
const numberFormat = new Intl.NumberFormat('vi-VN')
const RANK: Record<NoteStatus, number> = { new: 0, learning: 1, young: 2, mature: 3, suspended: 4 }
/** Chip colour of each status (base.css `.chip-*`). */
const STATUS_TONE: Record<NoteStatus, string> = {
  new: 'chip-primary',
  learning: 'chip-warning',
  young: 'chip-info',
  mature: 'chip-success',
  suspended: 'chip-muted',
}

const COMPARE: Record<Sort['key'], (a: Row, b: Row) => number> = {
  created: (a, b) => a.note.createdAt - b.note.createdAt,
  front: (a, b) => ja.compare(a.note.front, b.note.front),
  back: (a, b) => vi.compare(a.note.back, b.note.back),
  deck: (a, b) => vi.compare(a.deck, b.deck),
  status: (a, b) => RANK[a.status] - RANK[b.status],
  next: (a, b) => (a.next ?? Number.MAX_SAFE_INTEGER) - (b.next ?? Number.MAX_SAFE_INTEGER),
}

/**
 * Notes of the decks and every card. All reads start before any await, so the live query observes them.
 * One `equals` per deck (a getAll) rather than `anyOf`, which walks a cursor and is far slower on 10 000 rows.
 */
async function loadNotesAndCards(deckIds: string[]): Promise<[Note[], Card[]]> {
  const d = getDb()
  const [cards, ...perDeck] = await Promise.all([
    d.cards.toArray(),
    ...deckIds.map((id) => d.notes.where('deckId').equals(id).toArray()),
  ])
  return [perDeck.flat(), cards as Card[]]
}

function buildRows(notes: Note[], cards: Card[], deckPaths: Map<string, string>): Row[] {
  const byNote = new Map<string, Card[]>(notes.map((n) => [n.id, []]))
  for (const c of cards) byNote.get(c.noteId)?.push(c)
  return notes.map((note) => {
    const own = byNote.get(note.id) ?? []
    let next: number | undefined
    let leech = false
    for (const c of own) {
      if (c.fsrs.lapses >= LEECH_LAPSES) leech = true
      if (!c.suspended && c.fsrs.state !== 0 && (next === undefined || c.fsrs.due < next)) next = c.fsrs.due
    }
    const text = `${note.front}\n${note.back}`
    return {
      note,
      deck: deckPaths.get(note.deckId) ?? '',
      status: noteStatus(own),
      next,
      leech,
      text: text.toLowerCase(),
      folded: normalizeVietnamese(text),
    }
  })
}

/** Search matches the front or the back, as typed or without Vietnamese accents. */
function matches(row: Row, query: string, filters: Filters): boolean {
  if (filters.status === 'starred') {
    if (row.note.starredAt === undefined) return false
  } else if (filters.status === 'leech' ? !row.leech : filters.status !== 'all' && row.status !== filters.status) {
    return false
  }
  if (filters.tag !== '' && !row.note.tags.includes(filters.tag)) return false
  if (query === '') return true
  const folded = normalizeVietnamese(query)
  return row.text.includes(query.toLowerCase()) || (folded !== '' && row.folded.includes(folded))
}

/** One-line rows from here; below it (phones, and tablets beside the deck column) rows take two lines. */
const WIDE_QUERY = '(min-width: 1024px)'

function subscribeWide(onChange: () => void): () => void {
  const media = window.matchMedia?.(WIDE_QUERY)
  media?.addEventListener('change', onChange)
  return () => media?.removeEventListener('change', onChange)
}

const isWide = () => window.matchMedia?.(WIDE_QUERY).matches ?? false

/** The searchable, sortable, virtualised word table of a deck, with multi-select and bulk actions (TK §9). */
export default function NoteTable({ deckId, deckIds, decks }: NoteTableProps) {
  const deckKey = deckIds.join('\n')
  const data = useLiveQuery(() => loadNotesAndCards(deckKey.split('\n')), [deckKey])
  const [query, setQuery] = useState('')
  const [debounced, setDebounced] = useState('')
  const [filters, setFilters] = useState<Filters>(NO_FILTERS)
  const [sort, setSort] = useState<Sort>({ key: 'created', dir: 1 })
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set())
  const wide = useSyncExternalStore(subscribeWide, isWide)

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query.trim()), SEARCH_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [query])

  const rows = useMemo(
    () => (data ? buildRows(data[0], data[1], new Map(decks.map((x) => [x.id, x.path]))) : []),
    [data, decks],
  )
  const tags = useMemo(() => [...new Set(rows.flatMap((r) => r.note.tags))].sort(vi.compare), [rows])
  const shown = useMemo(() => {
    const compare = COMPARE[sort.key]
    return rows
      .filter((r) => matches(r, debounced, filters))
      .sort((a, b) => sort.dir * compare(a, b) || a.note.createdAt - b.note.createdAt)
  }, [rows, debounced, filters, sort])

  if (!data) {
    return (
      <p className="loading" role="status">
        Đang tải…
      </p>
    )
  }
  if (rows.length === 0) {
    return (
      <EmptyState
        icon="file"
        title="Tập này chưa có từ nào"
        body={<p>Dán cả danh sách từ vào trang Nhập thẻ, hoặc thêm từng thẻ một.</p>}
        actions={
          <Link className="btn btn-primary" to={`/import?deck=${deckId}`}>
            Nhập vào tập này
          </Link>
        }
      />
    )
  }

  const selectedNotes = shown.filter((r) => selected.has(r.note.id)).map((r) => r.note)
  const allSelected = selectedNotes.length > 0 && selectedNotes.length === shown.length
  const toggle = (id: string, on: boolean) =>
    setSelected((s) => {
      const next = new Set(s)
      if (on) next.add(id)
      else next.delete(id)
      return next
    })
  const toggleAll = () => setSelected(allSelected ? new Set() : new Set(shown.map((r) => r.note.id)))
  const clear = () => setSelected(new Set())
  const sortBy = (key: SortKey) =>
    setSort((s) => (s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: 1 }))

  return (
    <div className="note-table" data-selecting={selectedNotes.length > 0 || undefined}>
      <NoteFilters query={query} onQuery={setQuery} filters={filters} onFilters={setFilters} tags={tags} />
      <p className="note-count" aria-live="polite">
        {shown.length === rows.length
          ? `${numberFormat.format(rows.length)} từ`
          : `${numberFormat.format(shown.length)} / ${numberFormat.format(rows.length)} từ`}
      </p>
      {selectedNotes.length > 0 && (
        <BulkBar selected={selectedNotes} decks={decks} deckId={deckId} onDone={clear} onClear={clear} />
      )}
      <div
        className="note-grid"
        role="table"
        aria-label="Các từ trong tập"
        aria-rowcount={shown.length + 1}
        data-one-deck={deckIds.length === 1 || undefined}
      >
        <div className="note-row note-head" role="row" aria-rowindex={1}>
          <div className="note-cell note-check" role="columnheader">
            {/* The label fills the 44 px cell, so the whole cell is the tap target. */}
            <label className="note-check-hit">
              <input
                type="checkbox"
                aria-label="Chọn tất cả"
                checked={allSelected}
                ref={(el) => {
                  if (el) el.indeterminate = selectedNotes.length > 0 && !allSelected
                }}
                onChange={toggleAll}
                disabled={shown.length === 0}
              />
            </label>
          </div>
          {COLUMNS.map((c) => (
            <div
              key={c.key}
              className="note-cell"
              data-col={c.key}
              role="columnheader"
              aria-sort={sort.key === c.key ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined}
            >
              <button type="button" className="note-sort" onClick={() => sortBy(c.key)}>
                {c.label}
                <span className="note-sort-mark" aria-hidden="true">
                  {sort.key === c.key ? (sort.dir === 1 ? '▲' : '▼') : ''}
                </span>
              </button>
            </div>
          ))}
        </div>
        {shown.length === 0 ? (
          <p className="note-none">Không có từ nào khớp với tìm kiếm và bộ lọc.</p>
        ) : (
          <VirtualRows key={wide ? 'wide' : 'narrow'} rows={shown} wide={wide} selected={selected} onToggle={toggle} />
        )}
      </div>
    </div>
  )
}

interface VirtualRowsProps {
  rows: Row[]
  wide: boolean
  selected: ReadonlySet<string>
  onToggle: (id: string, on: boolean) => void
}

/** Only the rows in view (plus a few) are in the DOM, so 10 000 cards scroll smoothly. */
function VirtualRows({ rows, wide, selected, onToggle }: VirtualRowsProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const heightOf = (row: Row) => (wide ? ROW_HEIGHT_WIDE : ROW_HEIGHT_NARROW + (row.leech ? LEECH_EXTRA_NARROW : 0))
  // eslint-disable-next-line react-hooks/incompatible-library -- TanStack Virtual is the library the plan names
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: (i) => heightOf(rows[i]),
    overscan: 8,
    getItemKey: (i) => rows[i].note.id,
  })

  return (
    <div ref={scrollRef} className="note-scroll" role="rowgroup">
      <div className="note-space" style={{ height: virtualizer.getTotalSize() }}>
        {virtualizer.getVirtualItems().map((item) => {
          const row = rows[item.index]
          const { note, status, next, leech } = row
          return (
            <div
              key={item.key}
              className="note-row"
              role="row"
              aria-rowindex={item.index + 2}
              data-selected={selected.has(note.id) || undefined}
              data-leech={leech || undefined}
              style={{ height: heightOf(row), transform: `translateY(${item.start}px)` }}
            >
              <div className="note-cell note-check" role="cell">
                <label className="note-check-hit">
                  <input
                    type="checkbox"
                    aria-label={`Chọn ${note.front}`}
                    checked={selected.has(note.id)}
                    onChange={(e) => onToggle(note.id, e.target.checked)}
                  />
                </label>
              </div>
              <div className="note-cell" data-col="front" role="cell">
                <Link to={`/notes/${note.id}`} lang="ja">
                  {note.front}
                </Link>
                {note.starredAt !== undefined && (
                  <>
                    <Icon name="star" className="note-star" />
                    <span className="visually-hidden"> (gắn sao)</span>
                  </>
                )}
              </div>
              <div className="note-cell" data-col="back" role="cell">
                {note.back}
              </div>
              <div className="note-cell" data-col="deck" role="cell">
                {row.deck}
              </div>
              <div className="note-cell" data-col="status" role="cell">
                <span className={`chip ${STATUS_TONE[status]}`}>{STATUS_LABELS[status]}</span>
                {leech && <span className="chip chip-danger">Hay quên</span>}
              </div>
              <div className="note-cell" data-col="next" role="cell">
                <span className="note-cell-label">Ôn tới </span>
                {next === undefined ? '—' : formatDate(next)}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
