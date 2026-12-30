import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAiReady } from '../../ai/config'
import { getDb } from '../../db/db'
import { importSampleN5 } from '../../db/importService'
import { countReviewsSince, loadGoalDaysBefore } from '../../db/progress'
import { loadRecentNewWords } from '../../db/recentWords'
import { addExtraNew } from '../../db/study'
import type { Settings } from '../../db/types'
import { useHasVoice } from '../../hooks/useHasVoice'
import { useLiveQuery, useNow, useSettings } from '../../hooks/useLiveQuery'
import { useOnline } from '../../hooks/useOnline'
import { ACTIVATES, shortcutsBlocked } from '../../lib/shortcuts'
import { japaneseLines, speak } from '../../lib/speech'
import { dayStart } from '../../lib/srs/day'
import type { Rating } from '../../lib/srs/fsrs'
import { currentStreak } from '../../lib/stats'
import Button, { LinkButton } from '../../ui/Button'
import EmptyState from '../../ui/EmptyState'
import Icon from '../../ui/icons'
import { toast } from '../../ui/toast-store'
import DoneScreen, { EXTRA_NEW } from './DoneScreen'
import IosInstallHint from './IosInstallHint'
import StudyBanners from './StudyBanners'
import StudyCard from './StudyCard'
import StudyFilters from './StudyFilters'
import StudyNotifications from './StudyNotifications'
import RoadmapPanel from '../roadmap/RoadmapPanel'
import { useStudySession } from './useStudySession'
import './study.css'

/**
 * The same grade again within this time is a double press (a double tap, a bounced key): it would grade the
 * next card unseen, since cards can be graded before flipping. A different grade is deliberate and counts.
 */
const DOUBLE_PRESS_MS = 350

/**
 * Streak and today's reviews for the header and the done screen. The history before today is one live
 * query that a grade does not re-run (it adds a log after `from`); only today's count follows each grade.
 * `now` is refreshed every minute, so both move on at the 4:00 rollover.
 */
function useProgress(settings: Settings | undefined) {
  const now = useNow()
  const dayStartsAt = settings?.dayStartsAt
  const goal = settings?.minDailyGoal
  const from = dayStartsAt === undefined ? undefined : dayStart(now, dayStartsAt)
  const history = useLiveQuery(
    () => (from === undefined || goal === undefined ? undefined : loadGoalDaysBefore(getDb(), from, goal, dayStartsAt!)),
    [from, goal, dayStartsAt],
  )
  const today = useLiveQuery(() => (from === undefined ? undefined : countReviewsSince(getDb(), from)), [from])
  if (history === undefined || today === undefined || goal === undefined || dayStartsAt === undefined) return undefined
  return { streak: currentStreak(history, today >= goal, now, dayStartsAt), today, goal }
}

/**
 * Today's new words for "Đặt câu với từ vừa học", read only on the done screen with AI set up and online
 * (so grading never re-runs it).
 */
function useRecentWords(settings: Settings | undefined, enabled: boolean): string[] | undefined {
  const now = useNow()
  const from = settings ? dayStart(now, settings.dayStartsAt) : undefined
  const decks = settings?.selectedDeckIds.join(',')
  return useLiveQuery(
    () =>
      enabled && from !== undefined && settings
        ? loadRecentNewWords(getDb(), from, settings.selectedDeckIds).then((ns) => ns.map((n) => n.id))
        : undefined,
    [enabled, from, decks],
  )
}

export default function StudyPage() {
  const session = useStudySession()
  const settings = useSettings()
  const navigate = useNavigate()
  const hasVoice = useHasVoice('ja-JP')
  const noteCount = useLiveQuery(() => getDb().notes.count(), [])
  const progress = useProgress(settings)
  const [importing, setImporting] = useState(false)
  // Focus follows the session only once the learner has acted, never on page load.
  const [acted, setActed] = useState(false)
  const lastGrade = useRef<{ rating: Rating; at: number }>(undefined)

  const { card, note, counts, flipped } = session
  const aiReady = useAiReady()
  const online = useOnline()
  const practice = aiReady && online
  const done = noteCount !== 0 && noteCount !== undefined && !session.loading && !card
  const recentWords = useRecentWords(settings, practice && done)

  // The Japanese of the face on screen, read by the speaker button and P.
  const backShown = settings !== undefined && flipped !== settings.showBackFirst
  const sayable = note && settings && hasVoice ? japaneseLines(backShown ? note.back : note.front) : ''
  const say = () => {
    if (sayable && settings) speak(sayable, 'ja-JP', settings.speechRate)
  }
  const rate = (r: Rating) => {
    const now = Date.now()
    const last = lastGrade.current
    if (last && last.rating === r && now - last.at >= 0 && now - last.at < DOUBLE_PRESS_MS) return
    lastGrade.current = { rating: r, at: now }
    setActed(true)
    void session.rate(r)
  }
  const undo = () => {
    lastGrade.current = undefined
    setActed(true)
    void session.undo()
  }

  const onKeyDown = useEffectEvent((e: KeyboardEvent) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.repeat || shortcutsBlocked(e.target)) return
    const key = e.key.toLowerCase()
    if (key === 'u' || key === 'z') {
      if (session.canUndo) undo()
      return
    }
    if (!card || !note) return
    if (key === ' ' || key === 'enter') {
      if (e.target instanceof Element && e.target.closest(ACTIVATES)) return
      e.preventDefault()
      session.flip()
    } else if (key === '1' || key === 'arrowleft') {
      e.preventDefault()
      rate(1)
    } else if (key === '2' || key === 'arrowright') {
      e.preventDefault()
      rate(3)
    } else if (key === 'p') {
      say()
    } else if (key === 'e') {
      navigate(`/notes/${note.id}`)
    }
  })

  useEffect(() => {
    const listener = (e: KeyboardEvent) => onKeyDown(e)
    document.addEventListener('keydown', listener)
    return () => document.removeEventListener('keydown', listener)
  }, [])

  const addSample = async () => {
    setImporting(true)
    try {
      await importSampleN5(getDb())
      // The first card appearing is the confirmation; a toast would cover the grade bar.
      await session.reload()
    } catch {
      toast.show({ message: 'Không thêm được bộ mẫu N5. Hãy thử lại.' })
    } finally {
      setImporting(false)
    }
  }

  const moreNew = async () => {
    try {
      await addExtraNew(getDb(), EXTRA_NEW)
      await session.reload()
    } catch {
      toast.show({ message: 'Không thêm được từ mới. Hãy thử lại.' })
    }
  }

  const cardsLeft = counts.new + counts.learning + counts.review
  const reviewedToday = progress?.today ?? 0
  const progressMax = reviewedToday + cardsLeft

  let body
  if (noteCount === 0) {
    body = (
      <EmptyState
        title="Kho từ đang trống"
        body={<p>Nhập thẻ của bạn, hoặc bắt đầu ngay với 15 từ N5 có sẵn.</p>}
        actions={
          <>
            <LinkButton to="/import">Nhập thẻ</LinkButton>
            <Button variant="primary" onClick={addSample} disabled={importing}>
              Dùng bộ mẫu N5
            </Button>
          </>
        }
      />
    )
  } else if (noteCount === undefined || session.loading || !settings) {
    body = (
      <p className="loading" role="status">
        Đang tải…
      </p>
    )
  } else if (card && note) {
    body = (
      <StudyCard
        key={`${card.id}:${card.fsrs.reps}`}
        card={card}
        note={note}
        showBackFirst={settings.showBackFirst}
        flipped={flipped}
        previews={session.previews}
        focusOnShow={acted}
        onFlip={session.flip}
        onRate={rate}
        onSpeak={sayable ? say : undefined}
      />
    )
  } else {
    body = (
      <DoneScreen
        streak={progress?.streak ?? 0}
        reviewsToday={progress?.today ?? 0}
        nextLearningDue={session.nextLearningDue}
        unseenNew={session.unseenNew}
        onMoreNew={moreNew}
        practiceHref={recentWords && recentWords.length > 0 ? `/luyen?words=${recentWords.join(',')}` : undefined}
      />
    )
  }

  return (
    <div className="page study-page">
      <IosInstallHint />
      <StudyBanners cardsLeft={cardsLeft} onScopeChange={() => void session.reload().catch(() => {})} />
      <header className="study-head">
        <div className="study-head-top">
          <h1 className="study-title">Học hôm nay</h1>
          <div className="study-tools">
            {settings && noteCount !== undefined && (
              <StudyNotifications dayStartsAt={settings.dayStartsAt} hasData={noteCount > 0} />
            )}
            {noteCount !== undefined && noteCount > 0 && (
              <Link className="icon-btn" to="/quiz" aria-label="Quiz" title="Quiz: tự kiểm tra từ đã học">
                <Icon name="quiz" />
              </Link>
            )}
            {practice && (
              <Link className="icon-btn" to="/luyen" aria-label="Luyện giao tiếp" title="Luyện giao tiếp">
                <Icon name="chat" />
              </Link>
            )}
            {card && note && (
              <Link className="icon-btn" to={`/notes/${note.id}`} aria-label="Sửa thẻ" title="Sửa thẻ (E)" aria-keyshortcuts="E">
                <Icon name="edit" />
              </Link>
            )}
            <button
              type="button"
              className="icon-btn"
              onClick={undo}
              disabled={!session.canUndo}
              aria-label="Quay lại thẻ trước"
              title="Quay lại thẻ trước (U): huỷ lượt chấm vừa rồi để chấm lại"
              aria-keyshortcuts="U Z"
            >
              <Icon name="prev" />
            </button>
          </div>
        </div>
        {noteCount !== 0 && (
          <>
            <div
              className="study-progress"
              role="progressbar"
              aria-label="Tiến độ hôm nay"
              aria-valuemin={0}
              aria-valuemax={Math.max(1, progressMax)}
              aria-valuenow={reviewedToday}
              aria-valuetext={`Đã ôn ${reviewedToday} lượt, còn ${cardsLeft} thẻ`}
            >
              <span
                className="study-progress-fill"
                style={{ width: `${progressMax === 0 ? 0 : (100 * reviewedToday) / progressMax}%` }}
              />
            </div>
            <div className="study-meta">
              <ul className="study-counts" aria-label="Thẻ còn lại hôm nay">
                <li className="study-chip study-count-review">
                  <span className="study-count-label">Ôn:</span> <span className="study-count-num">{counts.review + counts.learning}</span>
                </li>
                <li className="study-chip study-count-new">
                  <span className="study-count-label">Mới:</span> <span className="study-count-num">{counts.new}</span>
                </li>
              </ul>
              {progress && (
                <Link className="study-streak" to="/stats" title="Xem thống kê">
                  Hôm nay {progress.today}/{progress.goal} · chuỗi {progress.streak} ngày
                  <Icon name="stats" size={14} />
                </Link>
              )}
            </div>
          </>
        )}
      </header>
      {settings && noteCount !== 0 && (
        // Lộ trình học of the deck studied (one deck); with several decks it offers to study one.
        <RoadmapPanel
          settings={settings}
          practice={practice}
          cardsLeft={session.loading ? undefined : cardsLeft}
          expanded={done}
          onPlanned={() => void session.reload().catch(() => {})}
        />
      )}
      {settings && noteCount !== 0 && <StudyFilters settings={settings} />}
      {body}
    </div>
  )
}
