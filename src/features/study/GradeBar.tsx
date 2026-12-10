import type { Rating } from '../../lib/srs/fsrs'

/** Two grades, as on Quizlet: "Chưa thuộc" is Again (1), "Đã thuộc" is Good (3) (spec §5.2). */
const GRADES: { rating: Rating; label: string; tone: string; keys: string }[] = [
  { rating: 1, label: 'Chưa thuộc', tone: 'again', keys: '1 ArrowLeft' },
  { rating: 3, label: 'Đã thuộc', tone: 'good', keys: '2 ArrowRight' },
]

interface GradeBarProps {
  previews: Record<Rating, string>
  onRate: (r: Rating) => void
}

/** The two grade buttons with the interval each one leads to. */
export default function GradeBar({ previews, onRate }: GradeBarProps) {
  return (
    <div className="grade-bar" role="group" aria-label="Chấm điểm">
      {GRADES.map(({ rating, label, tone, keys }) => (
        <button
          key={rating}
          type="button"
          className={`grade-btn grade-${tone}`}
          aria-keyshortcuts={keys}
          onClick={() => onRate(rating)}
        >
          <span className="grade-label">{label}</span>
          <span className="grade-interval">{previews[rating]}</span>
        </button>
      ))}
    </div>
  )
}
