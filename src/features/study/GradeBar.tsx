import type { Rating } from '../../lib/srs/fsrs'

const GRADES: { rating: Rating; label: string; tone: string }[] = [
  { rating: 1, label: 'Quên', tone: 'again' },
  { rating: 2, label: 'Khó', tone: 'hard' },
  { rating: 3, label: 'Nhớ', tone: 'good' },
  { rating: 4, label: 'Dễ', tone: 'easy' },
]

interface GradeBarProps {
  previews: Record<Rating, string>
  onRate: (r: Rating) => void
}

/** The four grade buttons with the interval each one leads to (§5). */
export default function GradeBar({ previews, onRate }: GradeBarProps) {
  return (
    <div className="grade-bar" role="group" aria-label="Chấm điểm">
      {GRADES.map(({ rating, label, tone }) => (
        <button
          key={rating}
          type="button"
          className={`grade-btn grade-${tone}`}
          aria-keyshortcuts={String(rating)}
          onClick={() => onRate(rating)}
        >
          <span className="grade-label">{label}</span>
          <span className="grade-interval">{previews[rating]}</span>
        </button>
      ))}
    </div>
  )
}
