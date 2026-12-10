import { memo, useRef, useState, type KeyboardEvent } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { READINGS_MEANING_PREFIX } from '../../lib/import/plan'
import { itemLabel, type ImportItem, type ImportSuggestion, type ItemStatus } from '../../lib/import/types'
import { cellValue, type EditableField } from './useImportWizard'

/** What the plan does with a row: shown next to its check status. */
export interface RowOutcome {
  label: string
  /** Why the row is skipped. */
  reason?: string
}

interface PreviewTableProps {
  items: ImportItem[]
  /** Positions in `items` of the rows to show (all, or only those with warnings/errors). */
  positions: number[]
  outcomes: Map<ImportItem, RowOutcome>
  onEdit: (pos: number, field: EditableField, value: string) => void
  onSuggestion: (pos: number, s: ImportSuggestion) => void
}

const COLUMNS = [
  { key: 'status', label: 'Trạng thái' },
  { key: 'word', label: 'Từ' },
  { key: 'reading', label: 'Cách đọc' },
  { key: 'meaning', label: 'Nghĩa' },
  { key: 'hanviet', label: 'Hán Việt' },
  { key: 'pos', label: 'Từ loại' },
  { key: 'jlpt', label: 'JLPT' },
  { key: 'tags', label: 'Tag' },
  { key: 'warnings', label: 'Cảnh báo' },
] as const

const STATUS_LABELS: Record<ItemStatus, string> = { ok: 'OK', warning: 'Cảnh báo', error: 'Lỗi' }

/** First guess of a row's height; rows are measured once rendered (they wrap on phones). */
const ESTIMATED_ROW_HEIGHT = 120

/** A warning without its "Dòng 3: " prefix (the row already says where it is), capitalised. */
function warningText(item: ImportItem, message: string): string {
  const prefix = `${itemLabel(item)}: `
  const text = message.startsWith(prefix) ? message.slice(prefix.length) : message
  return text.charAt(0).toLocaleUpperCase('vi') + text.slice(1)
}

interface EditCellProps {
  value: string
  label: string
  ja?: boolean
  placeholder?: string
  onCommit: (value: string) => void
}

/**
 * A text cell that commits on blur or Enter (one re-plan per edit, not per keystroke); Esc puts the value back.
 * The draft follows the committed value when it changes (e.g. romaji turned into kana).
 */
function EditCell({ value, label, ja, placeholder, onCommit }: EditCellProps) {
  const [draft, setDraft] = useState(value)
  const [shown, setShown] = useState(value)
  if (shown !== value) {
    setShown(value)
    setDraft(value)
  }
  const commit = () => {
    if (draft !== value) onCommit(draft)
    setDraft(value)
  }
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      commit()
    } else if (e.key === 'Escape') {
      setDraft(value)
    }
  }
  return (
    <input
      className={ja ? 'input pv-input input-ja' : 'input pv-input'}
      lang={ja ? 'ja' : undefined}
      aria-label={label}
      placeholder={placeholder}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={onKeyDown}
    />
  )
}

interface RowProps extends Partial<RowOutcome> {
  item: ImportItem
  pos: number
  onEdit: PreviewTableProps['onEdit']
  onSuggestion: PreviewTableProps['onSuggestion']
}

/** Visible label of a cell on phones (the header row is hidden there). */
const CellLabel = ({ children }: { children: string }) => (
  <span className="pv-label" aria-hidden="true">
    {children}
  </span>
)

/** One editable row; memoised so an edit re-renders only the row that changed. */
const PreviewRow = memo(function PreviewRow({ item, pos, label, reason, onEdit, onSuggestion }: RowProps) {
  const where = itemLabel(item)
  const block = item.kind === 'kanjiReadings'
  const text = (field: Exclude<EditableField, 'jlpt'>, label: string, ja = false, placeholder?: string) => (
    <div className="pv-cell" data-col={field} role="cell">
      <CellLabel>{label}</CellLabel>
      <EditCell
        value={cellValue(item, field)}
        label={`${label} (${where})`}
        ja={ja}
        placeholder={placeholder}
        onCommit={(v) => onEdit(pos, field, v)}
      />
    </div>
  )
  return (
    <>
      <div className="pv-cell" data-col="status" role="cell">
        <span className="pv-where">{where}</span>
        <span className={`status pv-status-${item.status}`}>{STATUS_LABELS[item.status]}</span>
        {label && <span className="pv-outcome">{label}</span>}
        {item.status === 'error' && item.source.trim() !== '' && (
          // The original text, so a row the parser could not split can be fixed by hand.
          <span className="pv-source">
            <span className="pv-source-label">Nội dung gốc: </span>
            <span lang="ja">{item.source}</span>
          </span>
        )}
      </div>
      {text('word', 'Từ', true, block ? 'gõ chữ Hán' : undefined)}
      {text('reading', 'Cách đọc', true, block ? 'ngăn bằng 、' : undefined)}
      {block ? (
        <div className="pv-cell" data-col="meaning" role="cell">
          <CellLabel>Nghĩa</CellLabel>
          <p className="pv-fixed">
            <span>
              {READINGS_MEANING_PREFIX}
              <span lang="ja">{cellValue(item, 'reading')}</span>
            </span>
          </p>
        </div>
      ) : (
        text('meaning', 'Nghĩa')
      )}
      {text('hanviet', 'Hán Việt')}
      {text('pos', 'Từ loại')}
      <div className="pv-cell" data-col="jlpt" role="cell">
        <CellLabel>JLPT</CellLabel>
        <select
          className="input pv-input"
          aria-label={`JLPT (${where})`}
          value={item.jlpt ?? ''}
          onChange={(e) => onEdit(pos, 'jlpt', e.target.value)}
        >
          <option value="">—</option>
          {['N5', 'N4', 'N3', 'N2', 'N1'].map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </select>
      </div>
      {text('tags', 'Tag')}
      <div className="pv-cell" data-col="warnings" role="cell">
        <ul className="pv-warnings">
          {item.warnings.map((w, i) => (
            <li key={`${w.code}-${i}`}>
              {warningText(item, w.message)}
              {w.suggestion && (
                <button
                  type="button"
                  className="btn btn-secondary pv-suggest"
                  onClick={() => w.suggestion && onSuggestion(pos, w.suggestion)}
                >
                  Dùng gợi ý: <span lang="ja">{w.suggestion.label}</span>
                </button>
              )}
            </li>
          ))}
          {reason && <li className="pv-reason">{reason}</li>}
        </ul>
      </div>
    </>
  )
})

/** The preview table (TK §8.6): a virtual list, so a 10 000-row file stays smooth; every cell is editable. */
export default function PreviewTable({ items, positions, outcomes, onEdit, onSuggestion }: PreviewTableProps) {
  return (
    <div className="pv-grid" role="table" aria-label="Xem trước các mục" aria-rowcount={positions.length + 1}>
      <div className="pv-row pv-head" role="row" aria-rowindex={1}>
        {COLUMNS.map((c) => (
          <div key={c.key} className="pv-cell" data-col={c.key} role="columnheader">
            {c.label}
          </div>
        ))}
      </div>
      {positions.length === 0 ? (
        <p className="pv-none">Không còn dòng nào có cảnh báo hay lỗi.</p>
      ) : (
        <VirtualRows items={items} positions={positions} outcomes={outcomes} onEdit={onEdit} onSuggestion={onSuggestion} />
      )}
    </div>
  )
}

function VirtualRows({ items, positions, outcomes, onEdit, onSuggestion }: PreviewTableProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  // eslint-disable-next-line react-hooks/incompatible-library -- TanStack Virtual is the library the plan names
  const virtualizer = useVirtualizer({
    count: positions.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ESTIMATED_ROW_HEIGHT,
    overscan: 6,
    getItemKey: (i) => positions[i],
  })

  return (
    <div ref={scrollRef} className="pv-scroll" role="rowgroup">
      <div className="pv-space" style={{ height: virtualizer.getTotalSize() }}>
        {virtualizer.getVirtualItems().map((v) => {
          const pos = positions[v.index]
          const item = items[pos]
          const outcome = outcomes.get(item)
          return (
            <div
              key={v.key}
              ref={virtualizer.measureElement}
              data-index={v.index}
              data-status={item.status}
              className="pv-row"
              role="row"
              aria-rowindex={v.index + 2}
              style={{ transform: `translateY(${v.start}px)` }}
            >
              <PreviewRow
                item={item}
                pos={pos}
                label={outcome?.label}
                reason={outcome?.reason}
                onEdit={onEdit}
                onSuggestion={onSuggestion}
              />
            </div>
          )
        })}
      </div>
    </div>
  )
}
