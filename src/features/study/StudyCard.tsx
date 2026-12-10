import type { Card, Note } from '../../db/types'
import type { Rating } from '../../lib/srs/fsrs'
import Flashcard from '../../ui/Flashcard'
import Icon from '../../ui/icons'
import { FaceText, Labels } from './CardFront'
import GradeBar from './GradeBar'

interface StudyCardProps {
  card: Card
  note: Note
  /** "Hiện mặt sau trước": the back is shown first and the flip reveals the front. */
  showBackFirst: boolean
  /** Turned away from the face shown first. */
  flipped: boolean
  previews: Record<Rating, string>
  /** Focus "Lật thẻ" when the card appears (after a grade or undo, not on page load). */
  focusOnShow: boolean
  onFlip: () => void
  onRate: (r: Rating) => void
  /** Reads the Japanese of the face on screen; undefined when it has none or there is no ja-JP voice. */
  onSpeak?: () => void
}

/** One showing of a card: the flashcard (tap to flip, swipe to grade) and the two grade buttons. */
export default function StudyCard({ card, note, showBackFirst, flipped, previews, focusOnShow, onFlip, onRate, onSpeak }: StudyCardProps) {
  const labels = <Labels card={card} note={note} />
  return (
    <>
      <div className="study-stage">
        <Flashcard
          front={
            <>
              {!showBackFirst && labels}
              <FaceText note={note} face="front" />
            </>
          }
          back={
            <>
              {showBackFirst && labels}
              <FaceText note={note} face="back" />
            </>
          }
          flipped={flipped !== showBackFirst}
          onFlip={onFlip}
          swipe={{ onLeft: () => onRate(1), onRight: () => onRate(3), leftLabel: 'Chưa thuộc', rightLabel: 'Đã thuộc' }}
          corner={
            onSpeak && (
              <button type="button" className="icon-btn" aria-label="Phát âm" aria-keyshortcuts="P" onClick={onSpeak}>
                <Icon name="speaker" />
              </button>
            )
          }
          autoFocus={focusOnShow}
        />
      </div>
      <GradeBar previews={previews} onRate={onRate} />
    </>
  )
}
