import { useEffect, useEffectEvent, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { getDb } from '../../db/db'
import { importSampleN5 } from '../../db/importService'
import { countReviewsSince, loadGoalDaysBefore } from '../../db/progress'
import { addExtraNew } from '../../db/study'
import type { Settings } from '../../db/types'
import { useHasVoice } from '../../hooks/useHasVoice'
import { useLiveQuery, useNow, useSettings } from '../../hooks/useLiveQuery'
import { speak } from '../../lib/speech'
import { dayStart } from '../../lib/srs/day'
import type { Rating } from '../../lib/srs/fsrs'
import { currentStreak } from '../../lib/stats'
import Button, { LinkButton } from '../../ui/Button'
import EmptyState from '../../ui/EmptyState'
import { toast } from '../../ui/toast-store'
import DoneScreen from './DoneScreen'
import IosInstallHint from './IosInstallHint'
import StudyBanners from './StudyBanners'
import StudyCard from './StudyCard'
import StudyFilters from './StudyFilters'
import { TYPE_INPUT_ID } from './TypeAnswer'
import { useStudySession } from './useStudySession'
import './study.css'

const EXTRA_NEW = 5

/** Shortcuts are off while typing in a field or while a dialog is open. */
function shortcutsBlocked(target: EventTarget | null): boolean {
  if (document.querySelector('[aria-modal="true"]')) return true
  return target instanceof Element && target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])') !== null
}

/** Space/Enter on these keeps its native meaning (press the button, follow the link). */
const ACTIVATES = 'button, a[href], summary, [role="button"]'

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

  const { card, note, counts, flipped } = session

  const say = () => {
    if (note && settings) speak(note.reading || note.word, 'ja-JP', settings.speechRate)
  }
  const flip = () => {
    if (flipped) return
    session.flip()
    if (settings?.autoPlayAudio) say()
  }
  const rate = (r: Rating) => {
    setActed(true)
    void session.rate(r)
  }
  const undo = () => {
    setActed(true)
    void session.undo()
  }

  const onKeyDown = useEffectEvent((e: KeyboardEvent) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.repeat || shortcutsBlocked(e.target)) return
    const key = e.key.toLowerCase()
    // Type mode before the back is shown: letters belong to the answer, even if the field lost focus.
    // An undo here would silently revert a grading from an earlier visit (the undo stack outlives the page).
    if (settings?.studyMode === 'type' && card && !flipped && /^[a-z]$/.test(key)) return
    if (key === 'u') {
      if (session.canUndo) undo()
      return
    }
    if (!card || !note) return
    if (key === ' ' || key === 'enter') {
      if (e.target instanceof Element && e.target.closest(ACTIVATES)) return
      e.preventDefault()
      if (flipped) return
      // Type mode checks the typed answer first; until then Space/Enter go back to the field.
      if (settings?.studyMode === 'type' && session.suggestedRating === undefined) {
        document.getElementById(TYPE_INPUT_ID)?.focus()
      } else {
        flip()
      }
    } else if (key >= '1' && key <= '4' && key.length === 1) {
      if (flipped) rate(Number(key) as Rating)
    } else if (key === 'p') {
      if (flipped && hasVoice) say()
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

  let body
  if (noteCount === 0) {
    body = (
      <EmptyState
        title="Kho từ đang trống"
        body={<p>Nhập danh sách từ của bạn, hoặc bắt đầu ngay với 15 từ N5 có sẵn.</p>}
        actions={
          <>
            <LinkButton to="/import">Nhập từ</LinkButton>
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
        mode={settings.studyMode}
        showHanviet={settings.showHanviet}
        flipped={flipped}
        forgotten={session.forgotten}
        previews={session.previews}
        suggestedRating={session.suggestedRating}
        focusOnShow={acted}
        onFlip={flip}
        onRate={rate}
        onSubmitTyped={session.submitTyped}
        onSpeak={hasVoice ? say : undefined}
      />
    )
  } else {
    body = (
      <DoneScreen
        streak={progress?.streak ?? 0}
        reviewsToday={progress?.today ?? 0}
        nextLearningDue={session.nextLearningDue}
        onMoreNew={moreNew}
      />
    )
  }

  return (
    <div className="page study-page">
      <IosInstallHint />
      <StudyBanners cardsLeft={cardsLeft} />
      <header className="study-head">
        <h1 className="study-title">Học hôm nay</h1>
        <ul className="study-counts" aria-label="Thẻ còn lại hôm nay">
          <li className="study-count study-count-new">
            <span className="study-count-label">Mới</span>
            <span className="study-count-num">{counts.new}</span>
          </li>
          <li className="study-count study-count-learning">
            <span className="study-count-label">Đang học</span>
            <span className="study-count-num">{counts.learning}</span>
          </li>
          <li className="study-count study-count-review">
            <span className="study-count-label">Cần ôn</span>
            <span className="study-count-num">{counts.review}</span>
          </li>
        </ul>
        {progress && (
          <p className="study-progress">
            <span>Chuỗi {progress.streak} ngày</span>
            <span>
              Hôm nay {progress.today}/{progress.goal} lượt
            </span>
          </p>
        )}
        <Button variant="ghost" className="study-undo" onClick={undo} disabled={!session.canUndo} aria-keyshortcuts="U">
          Hoàn tác
        </Button>
      </header>
      {settings && noteCount !== 0 && <StudyFilters settings={settings} />}
      {body}
    </div>
  )
}
