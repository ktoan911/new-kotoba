import { useEffect, useRef, type MouseEvent } from 'react'
import type { Card, Note } from '../../db/types'
import type { Rating } from '../../lib/srs/fsrs'
import CardBack from './CardBack'
import CardFront from './CardFront'
import GradeBar from './GradeBar'

interface StudyCardProps {
  card: Card
  note: Note
  showHanviet: boolean
  flipped: boolean
  forgotten: boolean
  previews: Record<Rating, string>
  /** Focus "Hiện đáp án" when the card appears (after a grading or undo, not on page load). */
  focusOnShow: boolean
  onFlip: () => void
  onRate: (r: Rating) => void
  onSpeak?: () => void
}

/** Clicks on these inside the card keep their own meaning instead of flipping it. */
const OWN_CLICK = 'a, button, input, textarea, select, summary, label'

/**
 * One card: front, back once flipped, then the grade bar.
 * Rendered with a key per showing of a card, so its local state (mnemonic) starts fresh.
 */
export default function StudyCard(props: StudyCardProps) {
  const { card, note, flipped, focusOnShow, onFlip } = props
  const showButtonRef = useRef<HTMLButtonElement>(null)
  const backRef = useRef<HTMLDivElement>(null)

  // Focus moves to "Hiện đáp án" only once the learner has acted, not on page load.
  useEffect(() => {
    if (focusOnShow) showButtonRef.current?.focus()
  }, [focusOnShow])

  // The revealed back takes focus, so screen readers read the answer.
  useEffect(() => {
    if (flipped) backRef.current?.focus()
  }, [flipped])

  const onCardClick = (e: MouseEvent<HTMLElement>) => {
    if (flipped || (e.target as Element).closest(OWN_CLICK)) return
    onFlip()
  }

  return (
    <>
      <section
        className={`study-card${flipped ? ' is-flipped' : ''}${!flipped ? ' is-tappable' : ''}`}
        aria-label="Thẻ đang học"
        onClick={onCardClick}
      >
        <CardFront card={card} note={note} />
        {flipped && (
          <CardBack
            ref={backRef}
            card={card}
            note={note}
            showHanviet={props.showHanviet}
            forgotten={props.forgotten}
            onSpeak={props.onSpeak}
          />
        )}
      </section>

      <div className="study-controls">
        {flipped ? (
          <GradeBar previews={props.previews} onRate={props.onRate} />
        ) : (
          <button
            ref={showButtonRef}
            type="button"
            className="btn btn-primary study-show"
            onClick={onFlip}
            aria-keyshortcuts="Space"
          >
            Hiện đáp án
          </button>
        )}
      </div>
    </>
  )
}
