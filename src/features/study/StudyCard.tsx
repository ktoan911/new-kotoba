import { useRef, useState } from 'react'
import type { Card, Note } from '../../db/types'
import type { Rating } from '../../lib/srs/fsrs'
import Flashcard from '../../ui/Flashcard'
import Icon from '../../ui/icons'
import KanjiButton from '../kanji/KanjiButton'
import KanjiSheet from '../kanji/KanjiSheet'
import SelectionChip from '../kanji/SelectionChip'
import { FaceText, Labels } from './CardFront'
import AskAiButton from '../assistant/AskAiButton'
import GradeBar from './GradeBar'
import StarButton from './StarButton'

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

/**
 * One showing of a card: the flashcard (tap to flip, swipe to grade), the two grade buttons and the kanji
 * lookup (the 漢 corner button, the chip over a selection and the sheet, which is modal).
 */
export default function StudyCard({ card, note, showBackFirst, flipped, previews, focusOnShow, onFlip, onRate, onSpeak }: StudyCardProps) {
  const cardRef = useRef<HTMLElement>(null)
  const [lookup, setLookup] = useState<string | null>(null)
  const labels = <Labels card={card} note={note} />
  const backShown = flipped !== showBackFirst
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
          flipped={backShown}
          onFlip={onFlip}
          swipe={{ onLeft: () => onRate(1), onRight: () => onRate(3), leftLabel: 'Chưa thuộc', rightLabel: 'Đã thuộc' }}
          corner={
            <>
              <StarButton noteId={note.id} />
              {onSpeak && (
                <button type="button" className="icon-btn" aria-label="Phát âm" aria-keyshortcuts="P" onClick={onSpeak}>
                  <Icon name="speaker" />
                </button>
              )}
              <KanjiButton text={backShown ? note.back : note.front} onOpen={setLookup} />
              <AskAiButton noteId={note.id} />
            </>
          }
          cardRef={cardRef}
          autoFocus={focusOnShow}
        />
      </div>
      <GradeBar previews={previews} onRate={onRate} />
      <SelectionChip cardRef={cardRef} onOpen={setLookup} />
      <KanjiSheet text={lookup ?? ''} open={lookup !== null} onClose={() => setLookup(null)} />
    </>
  )
}
