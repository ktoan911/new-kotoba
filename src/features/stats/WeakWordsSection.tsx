import { useState } from 'react'
import { Link } from 'react-router-dom'
import { getDb } from '../../db/db'
import { setStarred } from '../../db/starred'
import type { WeakWord } from '../../lib/stats'
import Button, { LinkButton } from '../../ui/Button'
import Icon from '../../ui/icons'
import { toast } from '../../ui/toast-store'

/** The Trợ lý request "Ví dụ với các từ này" opens with: the first three words. */
const askAbout = (words: WeakWord[]) =>
  `Mình hay quên các từ: ${words
    .slice(0, 3)
    .map((w) => w.note.front.split('\n')[0])
    .join(', ')}. Giải thích cách dùng, cho mỗi từ một câu ví dụ và mẹo phân biệt nếu dễ nhầm.`

/** Rows shown before "Xem thêm". */
const FIRST_ROWS = 5

/**
 * "Từ cần ôn" on Thống kê (spec 2026-12-14 §5.1): words answered Chưa thuộc in the last 30 study days, with
 * the reason, a link to the card and a ☆ to pick them for "Chỉ học từ gắn sao".
 */
export default function WeakWordsSection({ words, aiReady = false }: { words: WeakWord[]; aiReady?: boolean }) {
  const [all, setAll] = useState(false)
  const shown = all ? words : words.slice(0, FIRST_ROWS)

  const toggleStar = (w: WeakWord) => {
    setStarred(getDb(), w.note.id, w.note.starredAt === undefined).catch(() =>
      toast.show({ message: 'Không gắn sao được. Hãy thử lại.' }),
    )
  }

  return (
    <section className="stats-section panel weak-section" aria-labelledby="weak-title">
      <h2 className="section-title" id="weak-title">
        <span className="section-icon">
          <Icon name="alert" />
        </span>
        Từ cần ôn
      </h2>
      <p className="weak-sub">
        30 ngày học gần đây, gồm các lượt vẫn còn trong lịch sử · gắn sao để ôn riêng bằng "Chỉ học từ gắn sao"
      </p>
      {words.length === 0 ? (
        <p className="stats-none">Chưa có lượt Chưa thuộc trong 30 ngày học gần đây.</p>
      ) : (
        <>
          <ol className="lapse-list" aria-label="Từ cần ôn">
            {shown.map((w) => (
              <li key={w.note.id} className="weak-row">
                <Link className="lapse-link weak-link" to={`/notes/${w.note.id}`}>
                  <span className="lapse-word" lang="ja">
                    {w.note.front}
                  </span>
                  <span className="lapse-meaning">{w.note.back}</span>
                  <span className="weak-reason">
                    Chưa thuộc {w.again}/{w.total} lượt · {w.againDays} ngày
                  </span>
                </Link>
                <button
                  type="button"
                  className="icon-btn star-btn"
                  aria-label={`Gắn sao ${w.note.front}`}
                  aria-pressed={w.note.starredAt !== undefined}
                  title={w.note.starredAt !== undefined ? 'Bỏ sao' : 'Gắn sao'}
                  onClick={() => toggleStar(w)}
                >
                  <Icon name="star" />
                </button>
              </li>
            ))}
          </ol>
          <div className="weak-actions">
            {!all && words.length > FIRST_ROWS && (
              <Button variant="ghost" onClick={() => setAll(true)}>
                Xem thêm
              </Button>
            )}
            {aiReady && (
              <LinkButton to={`/tro-ly?q=${encodeURIComponent(askAbout(words))}`}>
                <Icon name="assistant" />
                Ví dụ với các từ này
              </LinkButton>
            )}
          </div>
        </>
      )}
    </section>
  )
}
