import type { Rating } from '../../lib/srs/fsrs'

/** Two grades, as on Quizlet: "Chưa thuộc" is Again (1), "Đã thuộc" is Good (3) (spec §5.2). */
const GRADES: { rating: Rating; label: string; variant: 'unknown' | 'known'; keys: string }[] = [
  { rating: 1, label: 'Chưa thuộc', variant: 'unknown', keys: '1 ArrowLeft' },
  { rating: 3, label: 'Đã thuộc', variant: 'known', keys: '2 ArrowRight' },
]

interface GradeBarProps {
  previews: Record<Rating, string>
  onRate: (r: Rating) => void
}

/** The two big grade buttons, each with the interval it leads to. Usable before or after flipping. */
export default function GradeBar({ previews, onRate }: GradeBarProps) {
  return (
    <div className="grade-bar" role="group" aria-label="Chấm điểm">
      {GRADES.map(({ rating, label, variant, keys }) => (
        <button
          key={rating}
          type="button"
          className={`btn btn-${variant} grade-btn`}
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
