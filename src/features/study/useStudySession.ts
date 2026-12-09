import { useCallback, useEffect, useRef, useState } from 'react'
import { getDb } from '../../db/db'
import { getSettings } from '../../db/settings'
import { grade, loadQueue, undo as undoGrade, undoDepth } from '../../db/study'
import type { Card, Note } from '../../db/types'
import { useSettings } from '../../hooks/useLiveQuery'
import { matchesMeaning, matchesReading, splitReadings } from '../../lib/kana/normalize'
import { formatInterval } from '../../lib/srs/format'
import { createScheduler, type Rating } from '../../lib/srs/fsrs'
import type { QueueCounts } from '../../lib/srs/queue'
import { toast } from '../../ui/toast-store'

/** Longest time one card may count towards study time (`ReviewLog.durationMs`). */
const MAX_DURATION_MS = 60_000
/** While the queue is empty, look again this often (learning cards falling due, the 4:00 rollover). */
const DONE_RECHECK_MS = 60_000

export interface StudySession {
  card?: Card
  note?: Note
  counts: QueueCounts
  flipped: boolean
  flip(): void
  rate(r: Rating): Promise<void>
  undo(): Promise<void>
  canUndo: boolean
  previews: Record<Rating, string>
  suggestedRating?: Rating
  submitTyped(text: string): void
  done: boolean
  nextLearningDue?: number
  reload(): Promise<void>
  /** The first queue load has not finished yet. */
  loading: boolean
  /** The current card was rated Quên earlier in this session, or is relearning: open its mnemonic. */
  forgotten: boolean
}

interface Loaded {
  card?: Card
  note?: Note
  counts: QueueCounts
  nextLearningDue?: number
  previews: Record<Rating, string>
  canUndo: boolean
  /** When the card appeared, for `durationMs`. */
  shownAt: number
}

const NO_COUNTS: QueueCounts = { new: 0, learning: 0, review: 0 }
const NO_PREVIEWS: Record<Rating, string> = { 1: '', 2: '', 3: '', 4: '' }

/** Whether a typed answer is right for this card (TK §9 "Chế độ gõ"). */
export function isTypedAnswerCorrect(card: Card, note: Note, text: string): boolean {
  switch (card.kind) {
    case 'recognize':
      return matchesMeaning(text, note.meaning)
    case 'kanjiReadings':
      return matchesReading(text, splitReadings(note.reading))
    default:
      return matchesReading(text, [...splitReadings(note.reading), note.word])
  }
}

/**
 * Today's study session. The queue is rebuilt with `loadQueue` after every grading and undo
 * (plan Review Focus 3), so limits and counts follow the clock, including the 4:00 day rollover.
 */
export function useStudySession(): StudySession {
  const settings = useSettings()
  const [loaded, setLoaded] = useState<Loaded>()
  const [flipped, setFlipped] = useState(false)
  const [typed, setTyped] = useState<{ text: string; correct: boolean }>()
  const busy = useRef(false)
  const loadSeq = useRef(0)
  const [forgottenIds, setForgottenIds] = useState<ReadonlySet<string>>(() => new Set())

  const reload = useCallback(async () => {
    const seq = ++loadSeq.current
    const d = getDb()
    const s = await getSettings(d)
    const now = Date.now()
    const { queue, counts, nextLearningDue, notes } = await loadQueue(d, {
      deckIds: s.selectedDeckIds,
      direction: s.cardDirection,
      now,
    })
    if (seq !== loadSeq.current) return // a newer load started meanwhile
    const card = queue[0]
    let previews = NO_PREVIEWS
    if (card) {
      const due = createScheduler(s).preview(card.fsrs, now)
      previews = {
        1: formatInterval(due[1] - now),
        2: formatInterval(due[2] - now),
        3: formatInterval(due[3] - now),
        4: formatInterval(due[4] - now),
      }
    }
    setLoaded({
      card,
      note: card && notes.get(card.noteId),
      counts,
      nextLearningDue,
      previews,
      canUndo: undoDepth() > 0,
      shownAt: now,
    })
    setFlipped(false)
    setTyped(undefined)
  }, [])

  const backgroundReload = useCallback(() => {
    reload().catch(() => toast.show({ message: 'Không tải được thẻ cần học. Hãy tải lại trang.' }))
  }, [reload])

  // Deck selection and direction decide the queue; the study mode does not.
  const scope = settings && JSON.stringify([settings.selectedDeckIds, settings.cardDirection])
  useEffect(() => {
    if (scope !== undefined) backgroundReload()
  }, [scope, backgroundReload])

  const done = loaded !== undefined && loaded.card === undefined
  useEffect(() => {
    if (!done) return
    const id = setInterval(backgroundReload, DONE_RECHECK_MS)
    return () => clearInterval(id)
  }, [done, backgroundReload])

  // Grading and undo wait for the queue to reload; extra presses meanwhile are dropped, so one
  // card can never be graded twice.
  const exclusive = useCallback(async (work: () => Promise<void>, failure: string) => {
    if (busy.current) return
    busy.current = true
    try {
      await work()
      await reload()
    } catch {
      toast.show({ message: failure })
    } finally {
      busy.current = false
    }
  }, [reload])

  const card = loaded?.card
  const note = loaded?.note
  const shownAt = loaded?.shownAt ?? 0
  const typedText = typed?.text

  const rate = useCallback(
    (r: Rating) =>
      exclusive(async () => {
        if (!card) return
        const now = Date.now()
        await grade(getDb(), card.id, r, {
          now,
          durationMs: Math.min(Math.max(0, now - shownAt), MAX_DURATION_MS),
          typedAnswer: typedText,
        })
        if (r === 1) setForgottenIds((ids) => new Set(ids).add(card.id))
      }, 'Không lưu được lượt chấm. Hãy thử lại.'),
    [exclusive, card, shownAt, typedText],
  )

  const undo = useCallback(
    () =>
      exclusive(async () => {
        await undoGrade(getDb())
      }, 'Không hoàn tác được. Hãy thử lại.'),
    [exclusive],
  )

  const flip = useCallback(() => setFlipped(true), [])

  const submitTyped = useCallback(
    (text: string) => {
      if (!card || !note) return
      setTyped({ text, correct: isTypedAnswerCorrect(card, note, text) })
    },
    [card, note],
  )

  return {
    card,
    note,
    counts: loaded?.counts ?? NO_COUNTS,
    flipped,
    flip,
    rate,
    undo,
    canUndo: loaded?.canUndo ?? false,
    previews: loaded?.previews ?? NO_PREVIEWS,
    suggestedRating: typed === undefined ? undefined : typed.correct ? 3 : 1,
    submitTyped,
    done,
    nextLearningDue: loaded?.nextLearningDue,
    reload,
    loading: loaded === undefined,
    forgotten: card !== undefined && (card.fsrs.state === 3 || forgottenIds.has(card.id)),
  }
}
