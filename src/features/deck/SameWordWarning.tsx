import { useDeferredValue } from 'react'
import { getDb } from '../../db/db'
import { findSameWord } from '../../db/sameWord'
import { useLiveQuery } from '../../hooks/useLiveQuery'
import Icon from '../../ui/icons'

const SHOWN = 3

/**
 * Under a field for a new word: the decks that already have it, with that card's back. It only warns; the
 * word can still be added. Nothing while the word is new.
 */
export default function SameWordWarning({ front, exceptId }: { front: string; exceptId?: string }) {
  const word = useDeferredValue(front)
  const same = useLiveQuery(() => findSameWord(getDb(), word, exceptId), [word, exceptId])
  return (
    <div role="status" className="same-word-live">
      {same && same.length > 0 && (
        <div className="same-word">
          <Icon name="alert" size={18} />
          <div>
            <strong>Từ này đã có trong Kho từ:</strong>
            <ul>
              {same.slice(0, SHOWN).map((x) => (
                <li key={x.noteId}>
                  Tập <b>{x.path}</b>: {x.back.split('\n')[0]}
                </li>
              ))}
              {same.length > SHOWN && <li>và {same.length - SHOWN} thẻ khác</li>}
            </ul>
          </div>
        </div>
      )}
    </div>
  )
}
