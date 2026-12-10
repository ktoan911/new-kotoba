import type { Note } from '../../db/types'
import { FaceText, type Face } from './CardFront'

interface CardBackProps {
  note: Note
  face: Face
}

/** The note form's preview: the other face, below a dashed line. */
export default function CardBack({ note, face }: CardBackProps) {
  return (
    <div className="card-back">
      <FaceText note={note} face={face} />
    </div>
  )
}
