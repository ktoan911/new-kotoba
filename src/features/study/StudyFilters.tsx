import { useId } from 'react'
import { getDb } from '../../db/db'
import { saveSettings } from '../../db/settings'
import type { Settings } from '../../db/types'
import { useLiveQuery } from '../../hooks/useLiveQuery'
import { deckPath, subtreeIds } from '../../lib/decks'
import { toast } from '../../ui/toast-store'

const MODES: Record<Settings['studyMode'], string> = { flip: 'Lật thẻ', type: 'Gõ đáp án' }
const DIRECTIONS: Record<Settings['cardDirection'], string> = {
  'ja-vi': 'Nhật → Việt',
  'vi-ja': 'Việt → Nhật',
  mixed: 'Trộn',
}

function save(patch: Partial<Settings>): void {
  saveSettings(getDb(), patch).catch(() => toast.show({ message: 'Không lưu được lựa chọn. Hãy thử lại.' }))
}

/** Decks that can be studied (not archived, not under an archived deck), by path. */
async function studyableDecks(): Promise<{ id: string; path: string }[]> {
  const decks = await getDb().decks.toArray()
  const active = subtreeIds(
    decks,
    decks.map((d) => d.id),
  )
  return [...active]
    .map((id) => ({ id, path: deckPath(decks, id) }))
    .sort((a, b) => a.path.localeCompare(b.path, 'vi'))
}

/** Which decks, study mode and card direction; every choice is saved in settings at once. */
export default function StudyFilters({ settings }: { settings: Settings }) {
  const modeId = useId()
  const directionId = useId()
  const decks = useLiveQuery(studyableDecks, [])
  const selected = settings.selectedDeckIds
  const deckLabel =
    selected.length === 0
      ? 'Tất cả các tập'
      : selected.length === 1
        ? (decks?.find((d) => d.id === selected[0])?.path ?? '1 tập')
        : `${selected.length} tập`

  const toggleDeck = (id: string, on: boolean) =>
    save({ selectedDeckIds: on ? [...selected, id] : selected.filter((x) => x !== id) })

  return (
    <details className="study-options">
      <summary>
        <span className="study-options-title">Tùy chọn học</span>
        <span className="study-options-summary">
          {deckLabel} · {MODES[settings.studyMode]} · {DIRECTIONS[settings.cardDirection]}
        </span>
      </summary>
      <div className="study-options-body">
        <fieldset className="study-decks">
          <legend>Tập</legend>
          <label className="study-check">
            <input
              type="checkbox"
              checked={selected.length === 0}
              onChange={() => save({ selectedDeckIds: [] })}
            />
            Tất cả các tập
          </label>
          {decks?.map((d) => (
            <label key={d.id} className="study-check">
              <input
                type="checkbox"
                checked={selected.includes(d.id)}
                onChange={(e) => toggleDeck(d.id, e.target.checked)}
              />
              {d.path}
            </label>
          ))}
        </fieldset>
        <div className="study-field">
          <label htmlFor={modeId}>Kiểu ôn</label>
          <select
            id={modeId}
            value={settings.studyMode}
            onChange={(e) => save({ studyMode: e.target.value as Settings['studyMode'] })}
          >
            {Object.entries(MODES).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div className="study-field">
          <label htmlFor={directionId}>Chiều thẻ</label>
          <select
            id={directionId}
            value={settings.cardDirection}
            onChange={(e) => save({ cardDirection: e.target.value as Settings['cardDirection'] })}
          >
            {Object.entries(DIRECTIONS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
      </div>
    </details>
  )
}
