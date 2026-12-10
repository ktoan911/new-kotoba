import { useEffect, useRef, type MouseEvent } from 'react'
import type { Card, Note, Settings } from '../../db/types'
import type { Rating } from '../../lib/srs/fsrs'
import CardBack from './CardBack'
import CardFront from './CardFront'
import GradeBar from './GradeBar'
import TypeAnswer, { TYPE_INPUT_ID } from './TypeAnswer'

interface StudyCardProps {
  card: Card
  note: Note
  mode: Settings['studyMode']
  showHanviet: boolean
  flipped: boolean
  forgotten: boolean
  previews: Record<Rating, string>
  suggestedRating?: Rating
  /** Flip mode: focus "Hiện đáp án" when the card appears (after a grading or undo, not on page load). */
  focusOnShow: boolean
  onFlip: () => void
  onRate: (r: Rating) => void
  onSubmitTyped: (text: string) => void
  onSpeak?: () => void
}

/** Clicks on these inside the card keep their own meaning instead of flipping it. */
const OWN_CLICK = 'a, button, input, textarea, select, summary, label'

/**
 * One card: front, the typed answer in type mode, back once flipped, then the grade bar.
 * Rendered with a key per showing of a card, so its local state (typed text, mnemonic) starts fresh.
 */
export default function StudyCard(props: StudyCardProps) {
  const { card, note, mode, flipped, suggestedRating, focusOnShow, onFlip } = props
  const showButtonRef = useRef<HTMLButtonElement>(null)
  const backRef = useRef<HTMLDivElement>(null)
  const typeMode = mode === 'type'

  // Type mode: the answer field takes focus as soon as the card appears, also on page load, so the first
  // letters typed never reach the U / E shortcuts. Flip mode moves focus only once the learner has acted.
  useEffect(() => {
    if (typeMode) document.getElementById(TYPE_INPUT_ID)?.focus()
    else if (focusOnShow) showButtonRef.current?.focus()
  }, [focusOnShow, typeMode])

  // In flip mode the revealed back takes focus, so screen readers read the answer. In type mode the
  // suggested grade button takes it instead (GradeBar).
  useEffect(() => {
    if (flipped && !typeMode) backRef.current?.focus()
  }, [flipped, typeMode])

  const onCardClick = (e: MouseEvent<HTMLElement>) => {
    if (flipped || typeMode || (e.target as Element).closest(OWN_CLICK)) return
    onFlip()
  }

  return (
    <>
      <section
        className={`study-card${flipped ? ' is-flipped' : ''}${!flipped && !typeMode ? ' is-tappable' : ''}`}
        aria-label="Thẻ đang học"
        onClick={onCardClick}
      >
        <CardFront card={card} note={note} />
        {typeMode && (
          <TypeAnswer
            kind={card.kind}
            correct={suggestedRating === undefined ? undefined : suggestedRating === 3}
            flipped={flipped}
            onSubmit={props.onSubmitTyped}
            onFlip={onFlip}
          />
        )}
        {flipped && (
          <CardBack
            ref={backRef}
            card={card}
            note={note}
            showHanviet={props.showHanviet}
            forgotten={props.forgotten || suggestedRating === 1}
            onSpeak={props.onSpeak}
          />
        )}
      </section>

      <div className="study-controls">
        {flipped ? (
          <GradeBar
            previews={props.previews}
            suggested={suggestedRating}
            focusSuggested={typeMode}
            onRate={props.onRate}
          />
        ) : (
          !typeMode && (
            <button
              ref={showButtonRef}
              type="button"
              className="btn btn-primary study-show"
              onClick={onFlip}
              aria-keyshortcuts="Space"
            >
              Hiện đáp án
            </button>
          )
        )}
      </div>
    </>
  )
}
