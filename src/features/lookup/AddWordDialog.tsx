import { useId, useState, type FormEvent } from 'react'
import { flushSync } from 'react-dom'
import { getDb } from '../../db/db'
import { addNote } from '../../db/notes'
import { createDeck } from '../../db/decks'
import { useLiveQuery, useSettings } from '../../hooks/useLiveQuery'
import { deckPath } from '../../lib/decks'
import Button from '../../ui/Button'
import Dialog from '../../ui/Dialog'
import { toast } from '../../ui/toast-store'

export interface NewWord {
  front: string
  back: string
}

/** localStorage key: the deck the last looked-up word went to, offered first next time. */
const LAST_DECK_KEY = 'kotoba.lookupDeck'

function lastDeck(): string | undefined {
  try {
    return localStorage.getItem(LAST_DECK_KEY) ?? undefined
  } catch {
    return undefined
  }
}

/** "Thêm vào tập" from Tra từ: the word as a new card (both faces editable) in a deck of your choice. */
export default function AddWordDialog({ word, onClose }: { word: NewWord; onClose: () => void }) {
  const formId = useId()
  const settings = useSettings()
  const decks = useLiveQuery(() => getDb().decks.toArray(), [])
  const open = (decks ?? []).filter((x) => !x.archived)
  const sorted = open.map((x) => ({ id: x.id, path: deckPath(decks ?? [], x.id) })).sort((a, b) => a.path.localeCompare(b.path, 'vi'))
  const [deckId, setDeckId] = useState<string>()
  const [front, setFront] = useState(word.front)
  const [back, setBack] = useState(word.back)
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)

  // The deck: the one picked here, else the last one used, else the one Học studies, else the first.
  const fallback =
    [lastDeck(), settings?.selectedDeckIds.length === 1 ? settings.selectedDeckIds[0] : undefined].find((id) => id && open.some((x) => x.id === id)) ??
    sorted[0]?.id
  const chosen = deckId ?? fallback

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!front.trim() || !back.trim()) {
      setError('Cần cả mặt trước và mặt sau.')
      return
    }
    setBusy(true)
    try {
      const d = getDb()
      let target = chosen
      if (!target) {
        // No deck yet: make "Từ đã tra".
        target = (await createDeck(d, { name: 'Từ đã tra' })).id
      }
      const exists = await d.notes.where('[deckId+front]').equals([target, front.trim()]).first()
      if (exists) {
        setError('Tập này đã có thẻ với mặt trước này.')
        setBusy(false)
        return
      }
      await addNote(d, target, { front: front.trim(), back: back.trim() })
      try {
        localStorage.setItem(LAST_DECK_KEY, target)
      } catch {
        // not kept: the next time starts from Học's deck
      }
      const name = decks ? deckPath(decks, target) || 'Từ đã tra' : 'tập'
      flushSync(onClose)
      toast.show({ message: `Đã thêm "${front.trim()}" vào tập "${name}"` })
    } catch {
      setError('Không thêm được. Hãy thử lại.')
      setBusy(false)
    }
  }

  return (
    <Dialog
      open
      title="Thêm vào tập"
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>Hủy</Button>
          <Button variant="primary" type="submit" form={formId} disabled={busy || decks === undefined}>
            Thêm thẻ
          </Button>
        </>
      }
    >
      <form id={formId} className="form" onSubmit={submit} noValidate>
        <label className="field">
          <span className="field-label">Tập</span>
          {sorted.length > 0 ? (
            <select className="input" value={chosen} onChange={(e) => setDeckId(e.target.value)}>
              {sorted.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.path}
                </option>
              ))}
            </select>
          ) : (
            <span className="field-hint">Chưa có tập nào: thẻ sẽ vào tập mới "Từ đã tra".</span>
          )}
        </label>
        <label className="field">
          <span className="field-label">Mặt trước</span>
          <input className="input" lang="ja" value={front} maxLength={200} onChange={(e) => setFront(e.target.value)} />
        </label>
        <label className="field">
          <span className="field-label">Mặt sau</span>
          <textarea className="input" rows={3} value={back} maxLength={1000} onChange={(e) => setBack(e.target.value)} />
        </label>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
      </form>
    </Dialog>
  )
}
