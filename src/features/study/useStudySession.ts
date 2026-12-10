import { useCallback, useEffect, useRef, useState } from 'react'
import { getDb } from '../../db/db'
import { getSettings } from '../../db/settings'
import { grade, loadQueue, undo as undoGrade, undoDepth } from '../../db/study'
import type { Card, Note, Settings } from '../../db/types'
import { setSessionDueCount } from '../../hooks/sessionDueCount'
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
  /** Identifies this showing of the card; a grade carrying an older turn is dropped. */
  turn: number
  /** The queue after `card`, in order: the next card is shown from here without waiting for the DB. */
  rest: Card[]
  /** Full notes known for the head of the queue (`loadQueue` returns those of the first cards). */
  notes: Map<string, Note>
  /** Queue cards counted as New. */
  newIds: ReadonlySet<string>
  /** Settings of the last queue load, for the interval labels of the cards shown from `rest`. */
  settings: Settings
}

const NO_COUNTS: QueueCounts = { new: 0, learning: 0, review: 0 }
const NO_PREVIEWS: Record<Rating, string> = { 1: '', 2: '', 3: '', 4: '' }

const isLearning = (c: Card) => c.fsrs.state === 1 || c.fsrs.state === 3

/** Counts of a queue, as `buildQueue` counts them (every queue card is in exactly one group). */
function countsOf(queue: Card[], newIds: ReadonlySet<string>): QueueCounts {
  const counts = { new: 0, learning: 0, review: 0 }
  for (const c of queue) {
    if (isLearning(c)) counts.learning++
    else if (newIds.has(c.id)) counts.new++
    else counts.review++
  }
  return counts
}

function previewsFor(card: Card | undefined, settings: Settings, now: number): Record<Rating, string> {
  if (!card) return NO_PREVIEWS
  const due = createScheduler(settings).preview(card.fsrs, now)
  return {
    1: formatInterval(due[1] - now),
    2: formatInterval(due[2] - now),
    3: formatInterval(due[3] - now),
    4: formatInterval(due[4] - now),
  }
}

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
 * Today's study session (TK §7.3–7.6, spec §9 "chấm điểm phản hồi dưới 50 ms").
 *
 * A grade shows the next card at once from the queue already in memory (`rest`): the note's other cards
 * are dropped as `grade` buries them, and counts follow. The write then runs in the background, in order
 * with other writes, and is followed by one queue rebuild that brings limits, counts, learning cards
 * falling due and the 4:00 rollover up to date without replacing the card on screen. The rebuild is
 * waited for instead when the known queue runs out (learn-ahead, done screen), and after undo.
 */
export function useStudySession(): StudySession {
  const settings = useSettings()
  const [loaded, setLoadedState] = useState<Loaded>()
  const loadedRef = useRef<Loaded>(undefined)
  const [flipped, setFlipped] = useState(false)
  const [typed, setTyped] = useState<{ text: string; correct: boolean }>()
  // Undo, or a grade at the end of the known queue, is running: other grades and undos are dropped.
  const busy = useRef(false)
  const loadSeq = useRef(0)
  // The turn that may be graded or undone now. It is set when a card is shown and cleared (0) the moment
  // a grade or undo starts, so a handler from before that (its re-render has not been committed yet, or
  // its reload was superseded) can neither grade the old card again nor undo a second entry.
  const currentTurn = useRef(0)
  const turnSeq = useRef(0)
  // Writes (grades, undo) run one after another, in the order they were made.
  const writes = useRef<Promise<unknown>>(Promise.resolve())
  const [forgottenIds, setForgottenIds] = useState<ReadonlySet<string>>(() => new Set())

  const setLoaded = useCallback((next: Loaded) => {
    loadedRef.current = next
    setLoadedState(next)
  }, [])

  const enqueue = useCallback(<T,>(job: () => Promise<T>): Promise<T> => {
    const p = writes.current.then(job)
    writes.current = p.catch(() => {})
    return p
  }, [])

  /** Shows the head of `queue` as a new turn. */
  const show = useCallback(
    (queue: Card[], notes: Map<string, Note>, newIds: ReadonlySet<string>, s: Settings, now: number, extra: Pick<Loaded, 'canUndo' | 'nextLearningDue'>) => {
      const turn = ++turnSeq.current
      currentTurn.current = turn
      const [card, ...rest] = queue
      setLoaded({
        card,
        note: card && notes.get(card.noteId),
        counts: countsOf(queue, newIds),
        previews: previewsFor(card, s, now),
        shownAt: now,
        turn,
        rest,
        notes,
        newIds,
        settings: s,
        ...extra,
      })
      setFlipped(false)
      setTyped(undefined)
    },
    [setLoaded],
  )

  /**
   * Rebuilds the queue from the DB, after the pending writes. `reconcile` keeps the card on screen (and
   * its flipped or typed state) when it is still in the queue; otherwise the queue head is shown.
   */
  const load = useCallback(
    async (mode: 'replace' | 'reconcile') => {
      const seq = ++loadSeq.current
      await writes.current
      const d = getDb()
      const s = await getSettings(d)
      const now = Date.now()
      const { queue, nextLearningDue, notes, newIds } = await loadQueue(d, {
        deckIds: s.selectedDeckIds,
        direction: s.cardDirection,
        now,
        settings: s,
      })
      if (seq !== loadSeq.current) return // a newer load or grade started meanwhile
      const extra = { canUndo: undoDepth() > 0, nextLearningDue }
      const current = loadedRef.current
      const shown = current?.card
      if (mode === 'reconcile' && current && shown) {
        const fresh = queue.find((c) => c.id === shown.id)
        if (fresh && fresh.fsrs.reps === shown.fsrs.reps) {
          const rest = queue.filter((c) => c.id !== shown.id)
          const known = new Map(current.notes)
          for (const [id, n] of notes) known.set(id, n)
          setLoaded({ ...current, ...extra, rest, notes: known, newIds, settings: s, counts: countsOf(queue, newIds) })
          return
        }
      }
      show(queue, notes, newIds, s, now, extra)
    },
    [setLoaded, show],
  )

  const reload = useCallback(() => load('replace'), [load])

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

  // The nav badge shows this session's count while Học is open (see useDueCount).
  const total = loaded && loaded.counts.new + loaded.counts.learning + loaded.counts.review
  useEffect(() => setSessionDueCount(total), [total])
  useEffect(() => () => setSessionDueCount(undefined), [])

  // Undo, and a grade at the end of the known queue, run alone and end with a reload; presses meanwhile
  // are dropped. Both pass the `turn` they were rendered with (the done screen has one too) and are also
  // dropped when it is no longer the current one, so a second press before the reload commits does nothing.
  const exclusive = useCallback(
    async (work: () => Promise<void>, failure: string, turn: number | undefined) => {
      if (busy.current || turn !== currentTurn.current) return
      busy.current = true
      currentTurn.current = 0
      loadSeq.current++ // drop the rebuild of an earlier grade still in flight
      try {
        await enqueue(work)
      } catch {
        toast.show({ message: failure })
      }
      try {
        await reload() // also after a failure, so the card gets a fresh turn and can be graded again
      } catch {
        toast.show({ message: 'Không tải được thẻ cần học. Hãy tải lại trang.' })
      } finally {
        busy.current = false
      }
    },
    [enqueue, reload],
  )

  const card = loaded?.card
  const note = loaded?.note
  const turn = loaded?.turn
  const typedText = typed?.text

  const rate = useCallback(
    async (r: Rating) => {
      const current = loadedRef.current
      if (busy.current || turn !== currentTurn.current || !current?.card) return
      const graded = current.card
      const now = Date.now()
      const gradeIt = async () => {
        await grade(getDb(), graded.id, r, {
          now,
          durationMs: Math.min(Math.max(0, now - current.shownAt), MAX_DURATION_MS),
          typedAnswer: typedText,
        })
        if (r === 1) setForgottenIds((ids) => new Set(ids).add(graded.id))
      }
      const failure = 'Không lưu được lượt chấm. Hãy thử lại.'

      // `grade` buries the note's other cards, except those in their learning steps.
      const rest = current.rest.filter((c) => c.noteId !== graded.noteId || isLearning(c))
      const next = rest[0]
      if (!next || !current.notes.has(next.noteId)) return exclusive(gradeIt, failure, turn)

      // Show the next card now; loads that started before this grade are stale.
      loadSeq.current++
      show(rest, current.notes, current.newIds, current.settings, now, {
        canUndo: true,
        nextLearningDue: current.nextLearningDue,
      })
      const seq = loadSeq.current
      try {
        await enqueue(gradeIt)
      } catch {
        toast.show({ message: failure })
        // Show the DB's queue again, with the card whose grade was lost back at its place.
        if (!busy.current) await reload().catch(() => toast.show({ message: 'Không tải được thẻ cần học. Hãy tải lại trang.' }))
        return
      }
      // One rebuild per grade, skipped when another grade already followed (it will rebuild).
      if (seq === loadSeq.current && !busy.current) {
        await load('reconcile').catch(() => toast.show({ message: 'Không tải được thẻ cần học. Hãy tải lại trang.' }))
      }
    },
    [exclusive, enqueue, load, reload, show, turn, typedText],
  )

  const undo = useCallback(
    () =>
      exclusive(async () => {
        await undoGrade(getDb())
      }, 'Không hoàn tác được. Hãy thử lại.', turn),
    [exclusive, turn],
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
