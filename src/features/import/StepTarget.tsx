import { useMemo, useState } from 'react'
import { normalizeVietnamese } from '../../lib/kana/normalize'
import Button from '../../ui/Button'
import { deckOptions } from '../deck/deckActions'
import type { ImportWizard, SourceFormat } from './useImportWizard'

const FORMAT_LABELS: Record<SourceFormat, string> = {
  json: 'JSON',
  csv: 'CSV',
  freetext: 'văn bản tự do',
}

const numberFormat = new Intl.NumberFormat('vi-VN')

/** Step 2: a new deck (name + parent) or an existing one (search + list) (TK §8.6). */
export default function StepTarget({ wizard }: { wizard: ImportWizard }) {
  const { decks = [], target, changeTarget, targetError, submitTarget, busy, format, items, goTo } = wizard
  const [query, setQuery] = useState('')
  const options = useMemo(() => {
    const archived = new Set(decks.filter((x) => x.archived).map((x) => x.id))
    return deckOptions(decks).map((o) => ({ ...o, archived: archived.has(o.id) }))
  }, [decks])
  const q = normalizeVietnamese(query.trim())
  const shown = q === '' ? options : options.filter((o) => normalizeVietnamese(o.path).includes(q))
  const noDecks = options.length === 0

  return (
    <div className="wizard-body">
      <p className="import-found">
        Đã đọc {numberFormat.format(items.length)} mục ({FORMAT_LABELS[format]}).
      </p>
      <fieldset className="choices">
        <legend className="field-label">Nhập vào đâu?</legend>
        <label className="choice">
          <input type="radio" name="import-mode" checked={target.mode === 'new'} onChange={() => changeTarget({ mode: 'new' })} />
          Tạo tập mới
        </label>
        {target.mode === 'new' && (
          <div className="import-sub">
            <label className="field">
              <span className="field-label">Tên tập mới</span>
              <input className="input" value={target.name} onChange={(e) => changeTarget({ name: e.target.value })} />
            </label>
            <label className="field">
              <span className="field-label">Tập cha</span>
              <select
                className="input"
                value={target.parentId}
                onChange={(e) => changeTarget({ parentId: e.target.value })}
              >
                <option value="">Không có (tập gốc)</option>
                {options.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.path}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
        <label className="choice">
          <input
            type="radio"
            name="import-mode"
            checked={target.mode === 'existing'}
            disabled={noDecks}
            onChange={() => changeTarget({ mode: 'existing' })}
          />
          Thêm vào tập có sẵn
        </label>
        {noDecks && <p className="field-hint choice-hint">Chưa có tập nào.</p>}
        {target.mode === 'existing' && !noDecks && (
          <div className="import-sub">
            <label className="field">
              <span className="field-label">Tìm tập</span>
              <input className="input" type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
            </label>
            <fieldset className="choices deck-pick">
              <legend className="visually-hidden">Chọn tập</legend>
              {shown.length === 0 && <p className="field-hint">Không có tập nào khớp.</p>}
              {shown.map((o) => (
                <label key={o.id} className="choice">
                  <input
                    type="radio"
                    name="import-deck"
                    checked={target.deckId === o.id}
                    onChange={() => changeTarget({ deckId: o.id })}
                  />
                  {o.path}
                  {o.archived && <span className="deck-pick-note">(đã lưu trữ)</span>}
                </label>
              ))}
            </fieldset>
          </div>
        )}
      </fieldset>
      {targetError && (
        <p className="form-error" role="alert">
          {targetError}
        </p>
      )}
      <div className="wizard-actions">
        <Button onClick={() => goTo('source')}>Quay lại</Button>
        <Button variant="primary" onClick={submitTarget} disabled={busy}>
          Xem trước
        </Button>
      </div>
    </div>
  )
}
