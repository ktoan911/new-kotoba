import { useId, useState } from 'react'
import Button, { LinkButton } from '../../ui/Button'

/** "Học thêm 10 từ mới" raises today's new-word limit by this much. */
export const EXTRA_NEW = 10

interface DoneScreenProps {
  streak: number
  reviewsToday: number
  /** When the next learning card falls due, if any. */
  nextLearningDue?: number
  /** New cards in scope left out by today's limit: "Học thêm 10 từ mới" shows only when there are some. */
  unseenNew: number
  onMoreNew: () => Promise<void>
  /** "Đặt câu với từ vừa học": a link to Luyện giao tiếp with today's new words, when AI is set up. */
  practiceHref?: string
}

const timeOf = (ts: number) => new Date(ts).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })

/** Shown when no card is left: the 済 hanko, streak, today's reviews, when to come back, and what next. */
export default function DoneScreen({ streak, reviewsToday, nextLearningDue, unseenNew, onMoreNew, practiceHref }: DoneScreenProps) {
  const titleId = useId()
  const [adding, setAdding] = useState(false)
  const studied = reviewsToday > 0

  const more = async () => {
    setAdding(true)
    try {
      await onMoreNew()
    } finally {
      setAdding(false)
    }
  }

  return (
    <section className="done" aria-labelledby={titleId}>
      {studied && (
        <div className="hanko" aria-hidden="true">
          <span className="hanko-char" lang="ja">
            済
          </span>
          <span className="hanko-streak">{streak} ngày</span>
        </div>
      )}
      <h2 id={titleId} className="done-title">
        {studied ? 'Xong bài hôm nay' : 'Chưa có thẻ nào cần học'}
      </h2>
      <ul className="done-facts">
        <li className="done-fact">
          <span className="done-fact-num">{reviewsToday}</span>{' '}
          <span className="done-fact-label">lượt ôn hôm nay</span>
        </li>
        <li className="done-fact">
          <span className="done-fact-num">{streak}</span>{' '}
          <span className="done-fact-label">ngày liên tiếp</span>
        </li>
      </ul>
      {nextLearningDue !== undefined && (
        <p className="done-next">
          Quay lại lúc <strong>{timeOf(nextLearningDue)}</strong> để học tiếp các thẻ đang học.
        </p>
      )}
      <div className="done-actions">
        {unseenNew > 0 && (
          <Button variant="primary" className="btn-lg" onClick={more} disabled={adding}>
            Học thêm {EXTRA_NEW} từ mới
          </Button>
        )}
        {practiceHref && (
          <LinkButton to={practiceHref} variant={unseenNew > 0 ? 'secondary' : 'primary'} className="btn-lg">
            Đặt câu với từ vừa học
          </LinkButton>
        )}
        <LinkButton to="/quiz" className="btn-lg">
          Quiz từ đã học
        </LinkButton>
        <LinkButton to="/flashcards" className="btn-lg">
          Lật thẻ tự do
        </LinkButton>
      </div>
    </section>
  )
}
