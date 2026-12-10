import { getDb } from '../../db/db'
import { saveSettings } from '../../db/settings'
import type { Settings } from '../../db/types'
import { useLiveQuery } from '../../hooks/useLiveQuery'
import { deckPath, subtreeIds } from '../../lib/decks'
import { toast } from '../../ui/toast-store'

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

/** Which decks to study; every choice is saved in settings at once. */
export default function StudyFilters({ settings }: { settings: Settings }) {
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
        <span className="study-options-summary">{deckLabel}</span>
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
      </div>
    </details>
  )
}
