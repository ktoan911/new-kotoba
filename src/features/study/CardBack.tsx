import type { RefObject } from 'react'
import type { Note } from '../../db/types'
import Button, { LinkButton } from '../../ui/Button'
import { FaceText, type Face } from './CardFront'

interface CardBackProps {
  note: Note
  /** The face revealed by the flip: the back, or the front with "Hiện mặt sau trước". */
  face: Face
  /** Undefined when there is no Japanese voice: the button is hidden. */
  onSpeak?: () => void
  /** The note form's preview: no "Phát âm"/"Sửa" buttons. */
  preview?: boolean
  ref?: RefObject<HTMLDivElement | null>
}

/** The side revealed by the flip, below the dashed line, with "Phát âm" and "Sửa". */
export default function CardBack({ note, face, onSpeak, preview, ref }: CardBackProps) {
  return (
    <div className="card-back" ref={ref} tabIndex={-1}>
      <FaceText note={note} face={face} />
      {!preview && (
        <div className="card-actions">
          {onSpeak && (
            <Button onClick={onSpeak} aria-keyshortcuts="P">
              Phát âm
            </Button>
          )}
          <LinkButton variant="ghost" to={`/notes/${note.id}`} aria-keyshortcuts="E">
            Sửa
          </LinkButton>
        </div>
      )}
    </div>
  )
}
