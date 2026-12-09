import type { Note } from '../../db/types'
import type { NoteStatus } from '../../lib/stats'

/** `leech` = "Hay quên": a card with `lapses ≥ LEECH_LAPSES` (TK §7.6). */
export type StatusFilter = NoteStatus | 'all' | 'leech'
export type JlptFilter = NonNullable<Note['jlpt']> | 'all' | 'none'

export interface Filters {
  status: StatusFilter
  /** '' = every tag */
  tag: string
  jlpt: JlptFilter
}

export const NO_FILTERS: Filters = { status: 'all', tag: '', jlpt: 'all' }

export const STATUS_LABELS: Record<NoteStatus, string> = {
  new: 'Mới',
  learning: 'Đang học',
  young: 'Đang nhớ',
  mature: 'Đã thuộc',
  suspended: 'Tạm ẩn',
}

const JLPT_LEVELS = ['N5', 'N4', 'N3', 'N2', 'N1'] as const

interface NoteFiltersProps {
  query: string
  onQuery: (q: string) => void
  filters: Filters
  onFilters: (f: Filters) => void
  /** Tags used in the deck, for the tag filter. */
  tags: string[]
}

/** Search box (word, reading, meaning, Hán Việt; accents ignored) and the status, tag and JLPT filters. */
export default function NoteFilters({ query, onQuery, filters, onFilters, tags }: NoteFiltersProps) {
  return (
    <div className="note-filters" role="search">
      <label className="field note-search">
        <span className="visually-hidden">Tìm từ</span>
        <input
          type="search"
          className="input"
          placeholder="Tìm từ, cách đọc, nghĩa, Hán Việt"
          value={query}
          onChange={(e) => onQuery(e.target.value)}
        />
      </label>
      <label className="field note-filter">
        <span className="field-label">Trạng thái</span>
        <select
          className="input"
          value={filters.status}
          onChange={(e) => onFilters({ ...filters, status: e.target.value as StatusFilter })}
        >
          <option value="all">Tất cả</option>
          {(Object.keys(STATUS_LABELS) as NoteStatus[]).map((s) => (
            <option key={s} value={s}>
              {STATUS_LABELS[s]}
            </option>
          ))}
          <option value="leech">Hay quên</option>
        </select>
      </label>
      <label className="field note-filter">
        <span className="field-label">Tag</span>
        <select className="input" value={filters.tag} onChange={(e) => onFilters({ ...filters, tag: e.target.value })}>
          <option value="">Tất cả</option>
          {tags.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </label>
      <label className="field note-filter">
        <span className="field-label">JLPT</span>
        <select
          className="input"
          value={filters.jlpt}
          onChange={(e) => onFilters({ ...filters, jlpt: e.target.value as JlptFilter })}
        >
          <option value="all">Tất cả</option>
          {JLPT_LEVELS.map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
          <option value="none">Không có</option>
        </select>
      </label>
    </div>
  )
}
