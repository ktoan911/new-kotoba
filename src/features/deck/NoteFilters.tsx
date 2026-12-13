import { STATUS_LABELS, type NoteStatus } from '../../lib/stats'
import Icon from '../../ui/icons'

/** `leech` = "Hay quên": a card with `lapses ≥ LEECH_LAPSES` (TK §7.6). `starred` = "Gắn sao" (☆). */
export type StatusFilter = NoteStatus | 'all' | 'leech' | 'starred'

export interface Filters {
  status: StatusFilter
  /** '' = every tag */
  tag: string
}

export const NO_FILTERS: Filters = { status: 'all', tag: '' }

interface NoteFiltersProps {
  query: string
  onQuery: (q: string) => void
  filters: Filters
  onFilters: (f: Filters) => void
  /** Tags used in the deck, for the tag filter. */
  tags: string[]
}

/** Search box (front or back; Vietnamese accents ignored) and the status and tag filters. */
export default function NoteFilters({ query, onQuery, filters, onFilters, tags }: NoteFiltersProps) {
  return (
    <div className="note-filters" role="search">
      <label className="search-field note-search">
        <span className="visually-hidden">Tìm từ</span>
        <Icon name="search" />
        <input
          type="search"
          className="input"
          placeholder="Tìm ở mặt trước hoặc mặt sau"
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
          <option value="starred">Gắn sao</option>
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
    </div>
  )
}
