import { Fragment, useEffect, useId, useState } from 'react'
import type { Phrase } from '../../../ai/kaiwa'
import { getDb } from '../../../db/db'
import { createDeck } from '../../../db/decks'
import { addNote } from '../../../db/notes'
import type { Deck } from '../../../db/types'
import Button from '../../../ui/Button'
import SameWordWarning from '../../deck/SameWordWarning'

/** The deck "Lưu thành thẻ" offers to create when the learner has none for conversation phrases. */
export const PHRASE_DECK_NAME = 'Hội thoại'
const NEW = '__new'

/** The back of a phrase card: its reading (when it differs) over its meaning. */
export function phraseBack(p: Phrase): string {
  const kana = p.kana.trim()
  return kana && kana !== p.ja.trim() ? `${kana}\n${p.vi}` : p.vi
}

/**
 * "Lưu thành thẻ": the phrases of a debrief become cards (front: the phrase; back: reading and meaning) in a
 * deck of the learner's choice, so they come back in Học. A phrase already in that deck is skipped.
 */
export default function PhraseSaver({ phrases }: { phrases: Phrase[] }) {
  const ids = useId()
  const [decks, setDecks] = useState<Deck[]>()
  const [picked, setPicked] = useState(() => phrases.map(() => true))
  const [deckId, setDeckId] = useState<string>(NEW)
  const [saving, setSaving] = useState(false)
  const [done, setDone] = useState<string>()
  const [error, setError] = useState<string>()

  useEffect(() => {
    let live = true
    getDb()
      .decks.toArray()
      .then((all) => {
        if (!live) return
        const active = all.filter((d) => !d.archived).sort((a, b) => a.name.localeCompare(b.name, 'vi'))
        setDecks(active)
        const phraseDeck = active.find((d) => d.name === PHRASE_DECK_NAME)
        if (phraseDeck) setDeckId(phraseDeck.id)
      })
      .catch(() => live && setDecks([]))
    return () => {
      live = false
    }
  }, [])

  const count = picked.filter(Boolean).length

  const save = async () => {
    if (count === 0 || saving) return
    setSaving(true)
    setError(undefined)
    try {
      const d = getDb()
      const target = deckId === NEW ? await createDeck(d, { name: PHRASE_DECK_NAME }) : decks?.find((x) => x.id === deckId)
      if (!target) throw new Error('no deck')
      const existing = new Set((await d.notes.where('deckId').equals(target.id).toArray()).map((n) => n.front.trim()))
      let added = 0
      let skipped = 0
      for (const [i, p] of phrases.entries()) {
        if (!picked[i]) continue
        if (existing.has(p.ja.trim())) {
          skipped++
          continue
        }
        await addNote(d, target.id, { front: p.ja.trim(), back: phraseBack(p) })
        existing.add(p.ja.trim())
        added++
      }
      setDone(
        `Đã lưu ${added} thẻ vào tập “${target.name}”${skipped ? ` (bỏ qua ${skipped} cụm đã có)` : ''}. Chúng sẽ xuất hiện khi bạn học.`,
      )
    } catch {
      setError('Không lưu được thẻ. Hãy thử lại.')
    } finally {
      setSaving(false)
    }
  }

  if (done) {
    return (
      <p className="kaiwa-saved" role="status">
        {done}
      </p>
    )
  }

  return (
    <div className="kaiwa-saver">
      <fieldset className="kaiwa-saver-list">
        <legend className="field-label">Chọn cụm để lưu thành thẻ</legend>
        {phrases.map((p, i) => (
          <Fragment key={i}>
            <label className="choice">
              <input
                type="checkbox"
                checked={picked[i]}
                onChange={(e) => setPicked((cur) => cur.map((v, j) => (j === i ? e.target.checked : v)))}
              />
              <span lang="ja">{p.ja}</span>
            </label>
            <SameWordWarning front={p.ja} />
          </Fragment>
        ))}
      </fieldset>
      <div className="field">
        <label className="field-label" htmlFor={`${ids}-deck`}>
          Lưu vào tập
        </label>
        <select id={`${ids}-deck`} className="input" value={deckId} onChange={(e) => setDeckId(e.target.value)} disabled={!decks}>
          {!decks?.some((d) => d.name === PHRASE_DECK_NAME) && <option value={NEW}>Tập mới: {PHRASE_DECK_NAME}</option>}
          {decks?.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="practice-actions">
        <Button variant="primary" onClick={() => void save()} disabled={count === 0 || saving || !decks}>
          {saving ? 'Đang lưu…' : `Lưu ${count} cụm thành thẻ`}
        </Button>
      </div>
    </div>
  )
}
