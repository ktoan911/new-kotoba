import { useId, useMemo, useState } from 'react'
import type { ImportPlan, OtherDeckPolicy, SameDeckPolicy } from '../../lib/import/plan'
import type { ImportItem } from '../../lib/import/types'
import Button from '../../ui/Button'
import PreviewTable, { type RowOutcome } from './PreviewTable'
import { countSuggestions, type ImportWizard } from './useImportWizard'

const numberFormat = new Intl.NumberFormat('vi-VN')
const n = (x: number) => numberFormat.format(x)

/** The error list stops here; the filter shows every error row in the table. */
const MAX_LISTED_ERRORS = 50

const SAME_DECK: { value: SameDeckPolicy; label: string }[] = [
  { value: 'update', label: 'Cập nhật nội dung, giữ tiến độ' },
  { value: 'skip', label: 'Bỏ qua' },
]

/** TK §8.5: asked once for the whole import. */
const OTHER_DECK: { value: OtherDeckPolicy; label: string }[] = [
  { value: 'keep', label: 'Giữ ở tập cũ' },
  { value: 'move', label: 'Chuyển sang tập này' },
  { value: 'copy', label: 'Tạo bản riêng' },
]

function outcomesOf(plan: ImportPlan): Map<ImportItem, RowOutcome> {
  const out = new Map<ImportItem, RowOutcome>()
  for (const w of plan.create) out.set(w.item, { label: 'Mới' })
  for (const w of plan.update) out.set(w.item, { label: 'Cập nhật' })
  for (const w of plan.move) out.set(w.item, { label: 'Chuyển tập' })
  for (const s of plan.skipped) out.set(s.item, { label: 'Bỏ qua', reason: s.reason })
  for (const it of plan.errors) out.set(it, { label: 'Không ghi' })
  return out
}

/** Step 3: summary, duplicate choices and the editable preview table (TK §8.6). */
export default function StepPreview({ wizard }: { wizard: ImportWizard }) {
  const { plan, items, sameDeck, setSameDeck, otherDeck, setOtherDeck, busy, writeError } = wizard
  const [onlyFlagged, setOnlyFlagged] = useState(false)
  const outcomes = useMemo(() => (plan ? outcomesOf(plan) : new Map<ImportItem, RowOutcome>()), [plan])
  const positions = useMemo(() => {
    const all = items.map((_, i) => i)
    return onlyFlagged ? all.filter((i) => items[i].status !== 'ok') : all
  }, [items, onlyFlagged])
  const suggestions = useMemo(() => countSuggestions(items), [items])
  const errorsTitleId = useId()

  if (!plan) return null
  const errorMessages = plan.errors.flatMap((it) => it.warnings.map((w) => w.message))
  const nothingToWrite = plan.create.length + plan.update.length + plan.move.length === 0
  const counts: [string, number][] = [
    ['Từ mới', plan.create.length],
    ['Cập nhật', plan.update.length],
    ['Chuyển tập', plan.move.length],
    ['Bỏ qua', plan.skipped.length],
    ['Lỗi', plan.errors.length],
  ]

  return (
    <div className="wizard-body">
      <dl className="pv-summary">
        {counts.map(([label, value]) => (
          <div key={label} className="pv-summary-item" data-kind={label === 'Lỗi' && value !== 0 ? 'error' : undefined}>
            <dt>{label}</dt>
            <dd>{n(value)}</dd>
          </div>
        ))}
      </dl>

      {errorMessages.length > 0 && (
        <section className="pv-errors" aria-labelledby={errorsTitleId}>
          <h3 id={errorsTitleId}>Mục lỗi (không được ghi, sửa trong bảng để ghi)</h3>
          <ul>
            {errorMessages.slice(0, MAX_LISTED_ERRORS).map((m, i) => (
              <li key={i}>{m}</li>
            ))}
          </ul>
          {errorMessages.length > MAX_LISTED_ERRORS && (
            <p className="field-hint">
              … và {n(errorMessages.length - MAX_LISTED_ERRORS)} lỗi khác. Bật "Chỉ dòng có cảnh báo/lỗi" để xem hết.
            </p>
          )}
        </section>
      )}

      <div className="pv-choices">
        <fieldset className="choices">
          <legend className="field-label">Từ đã có trong tập này</legend>
          {SAME_DECK.map((o) => (
            <label key={o.value} className="choice">
              <input
                type="radio"
                name="import-same-deck"
                checked={sameDeck === o.value}
                onChange={() => setSameDeck(o.value)}
              />
              {o.label}
            </label>
          ))}
        </fieldset>
        {plan.otherDeckConflicts > 0 && (
          <fieldset className="choices">
            <legend className="field-label">{n(plan.otherDeckConflicts)} từ đã có ở tập khác</legend>
            {OTHER_DECK.map((o) => (
              <label key={o.value} className="choice">
                <input
                  type="radio"
                  name="import-other-deck"
                  checked={otherDeck === o.value}
                  onChange={() => setOtherDeck(o.value)}
                />
                {o.label}
              </label>
            ))}
          </fieldset>
        )}
      </div>

      <div className="pv-tools">
        <label className="choice">
          <input type="checkbox" checked={onlyFlagged} onChange={(e) => setOnlyFlagged(e.target.checked)} />
          Chỉ dòng có cảnh báo/lỗi
        </label>
        <p className="pv-count" aria-live="polite">
          {positions.length === items.length ? `${n(items.length)} dòng` : `${n(positions.length)} / ${n(items.length)} dòng`}
        </p>
        {suggestions > 0 && (
          <Button onClick={wizard.applyAllSuggestions}>Áp dụng mọi gợi ý ({n(suggestions)})</Button>
        )}
      </div>
      <p className="field-hint">Sửa trực tiếp trong ô; nhấn Enter hoặc rời ô để kiểm tra lại dòng đó.</p>

      <PreviewTable
        items={items}
        positions={positions}
        outcomes={outcomes}
        onEdit={wizard.editCell}
        onSuggestion={wizard.applySuggestion}
      />

      {writeError && (
        <p className="form-error" role="alert">
          {writeError}
        </p>
      )}
      {nothingToWrite && (
        <p className="field-hint">
          {plan.errors.length > 0
            ? 'Không có mục nào để ghi. Hãy sửa các dòng lỗi.'
            : 'Không có mục nào để ghi: mọi mục đều bị bỏ qua.'}
        </p>
      )}
      <div className="wizard-actions">
        <Button onClick={() => wizard.goTo('target')}>Quay lại</Button>
        <Button variant="primary" onClick={wizard.confirm} disabled={busy || nothingToWrite}>
          Xác nhận nhập
        </Button>
      </div>
    </div>
  )
}
