import { useId, useState } from 'react'
import Button, { LinkButton } from '../../ui/Button'

interface DoneScreenProps {
  streak: number
  reviewsToday: number
  /** When the next learning card falls due, if any. */
  nextLearningDue?: number
  onMoreNew: () => Promise<void>
}

const timeOf = (ts: number) => new Date(ts).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })

/** Shown when no card is left: the 済 hanko, streak, today's reviews and when to come back. */
export default function DoneScreen({ streak, reviewsToday, nextLearningDue, onMoreNew }: DoneScreenProps) {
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
        <li>
          Chuỗi <strong>{streak} ngày</strong>
        </li>
        <li>
          Hôm nay đã ôn <strong>{reviewsToday} lượt</strong>
        </li>
        {nextLearningDue !== undefined && (
          <li>
            Quay lại lúc <strong>{timeOf(nextLearningDue)}</strong> để học tiếp các thẻ đang học
          </li>
        )}
      </ul>
      <div className="done-actions">
        <Button variant="primary" onClick={more} disabled={adding}>
          Học thêm 5 từ
        </Button>
        <LinkButton to="/practice">Luyện tập tự do</LinkButton>
      </div>
    </section>
  )
}
