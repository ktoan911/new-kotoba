import { useRef } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import type { PlanRow, PlanStatus } from '../../lib/flashImport/plan'

export const STATUS_LABELS: Record<PlanStatus, string> = {
  new: 'Mới',
  update: 'Cập nhật',
  duplicate: 'Trùng',
  missing: 'Thiếu mặt',
}

const ORDER: PlanStatus[] = ['new', 'update', 'duplicate', 'missing']

/** Chip colour of each status (base.css `.chip-*`). */
const TONE: Record<PlanStatus, string> = {
  new: 'chip-primary',
  update: 'chip-warning',
  duplicate: 'chip-muted',
  missing: 'chip-danger',
}

/** Above this many rows only the rows in view are rendered. */
export const VIRTUAL_FROM = 200
const ROW_HEIGHT = 60

export function countByStatus(rows: PlanRow[]): Record<PlanStatus, number> {
  const counts: Record<PlanStatus, number> = { new: 0, update: 0, duplicate: 0, missing: 0 }
  for (const r of rows) counts[r.status]++
  return counts
}

function PreviewRow({ row }: { row: PlanRow }) {
  return (
    <>
      <span className={`chip import-status ${TONE[row.status]}`}>{STATUS_LABELS[row.status]}</span>
      {row.status === 'missing' ? (
        <span className="import-source">
          Dòng {row.line}: {row.source}
        </span>
      ) : (
        <>
          <span className="import-front" lang="ja">
            {row.front}
          </span>
          <span className="import-back">{row.back}</span>
        </>
      )}
    </>
  )
}

/** Large previews: a fixed-height scroll box with only the rows in view in the DOM. */
function VirtualList({ rows }: { rows: PlanRow[] }) {
  const scrollRef = useRef<HTMLDivElement>(null)
  // eslint-disable-next-line react-hooks/incompatible-library -- TanStack Virtual, as in Kho từ
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 8,
  })
  return (
    <div ref={scrollRef} className="import-rows import-scroll">
      <ol className="import-space" style={{ height: virtualizer.getTotalSize() }}>
        {virtualizer.getVirtualItems().map((item) => (
          <li
            key={item.key}
            className="import-row import-row-virtual"
            data-status={rows[item.index].status}
            style={{ height: ROW_HEIGHT, transform: `translateY(${item.start}px)` }}
          >
            <PreviewRow row={rows[item.index]} />
          </li>
        ))}
      </ol>
    </div>
  )
}

interface ImportPreviewProps {
  rows: PlanRow[]
  /** The target deck's cards are still being read: statuses are not known yet. */
  loading?: boolean
  /** Line of a card an unclosed quote ran on (unclosedQuoteLine). */
  quoteLine?: number
}

/** Count chips per status, then every card with its status (Mới / Cập nhật / Trùng / Thiếu mặt). */
export default function ImportPreview({ rows, loading = false, quoteLine }: ImportPreviewProps) {
  const counts = countByStatus(rows)
  return (
    <div className="import-preview">
      <ul className="import-chips" aria-label="Số thẻ theo trạng thái">
        {ORDER.map((s) => (
          <li key={s} className={`chip import-chip ${TONE[s]}`}>
            {STATUS_LABELS[s]}: <strong>{counts[s]}</strong>
          </li>
        ))}
      </ul>
      {quoteLine !== undefined && (
        <p className="import-warning" role="note">
          Dòng {quoteLine} có dấu ngoặc kép (") chưa đóng, nên các dòng sau nó bị gộp vào một thẻ. Hãy thêm dấu " đóng
          hoặc xóa dấu " thừa.
        </p>
      )}
      {loading ? (
        <p className="import-empty" role="status">
          Đang so sánh với các thẻ trong tập…
        </p>
      ) : rows.length === 0 ? (
        <p className="import-empty">Chưa có thẻ nào. Dán văn bản hoặc chọn tệp ở bước 1.</p>
      ) : rows.length > VIRTUAL_FROM ? (
        <VirtualList rows={rows} />
      ) : (
        <ol className="import-rows">
          {rows.map((r, i) => (
            <li key={i} className="import-row" data-status={r.status}>
              <PreviewRow row={r} />
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}
