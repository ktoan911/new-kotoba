import { useEffect, useRef } from 'react'
import type { Rating } from '../../lib/srs/fsrs'

const GRADES: { rating: Rating; label: string; tone: string }[] = [
  { rating: 1, label: 'Quên', tone: 'again' },
  { rating: 2, label: 'Khó', tone: 'hard' },
  { rating: 3, label: 'Nhớ', tone: 'good' },
  { rating: 4, label: 'Dễ', tone: 'easy' },
]

interface GradeBarProps {
  previews: Record<Rating, string>
  /** From typing: Nhớ when the answer was right, Quên when wrong. */
  suggested?: Rating
  /** Move focus to the suggested button when the bar appears (type mode). */
  focusSuggested: boolean
  onRate: (r: Rating) => void
}

/** The four grade buttons with the interval each one leads to (§5). */
export default function GradeBar({ previews, suggested, focusSuggested, onRate }: GradeBarProps) {
  const suggestedRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (focusSuggested) suggestedRef.current?.focus()
  }, [focusSuggested])

  return (
    <div className="grade-bar" role="group" aria-label="Chấm điểm">
      {GRADES.map(({ rating, label, tone }) => {
        const isSuggested = rating === suggested
        return (
          <button
            key={rating}
            ref={isSuggested ? suggestedRef : undefined}
            type="button"
            className={`grade-btn grade-${tone}`}
            data-suggested={isSuggested ? 'true' : undefined}
            aria-keyshortcuts={String(rating)}
            onClick={() => onRate(rating)}
          >
            <span className="grade-label">{label}</span>
            <span className="grade-interval">{previews[rating]}</span>
            {isSuggested && <span className="grade-suggested">Gợi ý</span>}
          </button>
        )
      })}
    </div>
  )
}
