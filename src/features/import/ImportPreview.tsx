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

/** Above this many rows only the rows in view are rendered. */
export const VIRTUAL_FROM = 200
const ROW_HEIGHT = 64

export function countByStatus(rows: PlanRow[]): Record<PlanStatus, number> {
  const counts: Record<PlanStatus, number> = { new: 0, update: 0, duplicate: 0, missing: 0 }
  for (const r of rows) counts[r.status]++
  return counts
}

function PreviewRow({ row }: { row: PlanRow }) {
  return (
    <>
      <span className={`import-status import-status-${row.status}`}>{STATUS_LABELS[row.status]}</span>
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
    <div ref={scrollRef} className="import-scroll">
      <ol className="import-rows" style={{ height: virtualizer.getTotalSize() }}>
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

/** Count chips per status, then every card with its status (Mới / Cập nhật / Trùng / Thiếu mặt). */
export default function ImportPreview({ rows }: { rows: PlanRow[] }) {
  const counts = countByStatus(rows)
  return (
    <section className="import-preview" aria-label="Xem trước">
      <ul className="import-chips" aria-label="Số thẻ theo trạng thái">
        {ORDER.map((s) => (
          <li key={s} className={`import-chip import-status-${s}`}>
            {STATUS_LABELS[s]}: <strong>{counts[s]}</strong>
          </li>
        ))}
      </ul>
      {rows.length === 0 ? (
        <p className="field-hint">Chưa có thẻ nào. Dán văn bản hoặc chọn tệp.</p>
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
    </section>
  )
}
