import type { Card, Note } from '../../db/types'
import { LEECH_LAPSES } from '../../lib/stats'

export type Face = 'front' | 'back'

/** The text of one face: the front is Japanese (`lang="ja"`); the back may hold an old note's image. */
export function FaceText({ note, face }: { note: Note; face: Face }) {
  if (face === 'front') {
    return (
      <p className="card-text card-text-front" lang="ja">
        {note.front}
      </p>
    )
  }
  return (
    <>
      <p className="card-text card-text-back">{note.back}</p>
      {note.image && <img className="card-image" src={note.image} alt="Ảnh minh họa của thẻ" />}
    </>
  )
}

interface CardFrontProps {
  card: Card
  note: Note
  /** The face shown first: the front, or the back with "Hiện mặt sau trước". */
  face: Face
}

function Labels({ card, note }: Omit<CardFrontProps, 'face'>) {
  const leech = card.fsrs.lapses >= LEECH_LAPSES
  if (note.tags.length === 0 && card.fsrs.state !== 0 && !leech) return null
  return (
    <div className="card-labels">
      {note.tags.map((t) => (
        <span key={t} className="card-label card-label-tag">
          {t}
        </span>
      ))}
      {card.fsrs.state === 0 && <span className="card-label card-label-new">Thẻ mới</span>}
      {leech && <span className="card-label card-label-leech">Hay quên</span>}
    </div>
  )
}

/** The side of the card shown first, with its labels (tags, new, "Hay quên"). */
export default function CardFront({ card, note, face }: CardFrontProps) {
  return (
    <div className="card-front">
      <Labels card={card} note={note} />
      <FaceText note={note} face={face} />
    </div>
  )
}
