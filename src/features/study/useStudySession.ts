import { useCallback, useEffect, useRef, useState } from 'react'
import { getDb } from '../../db/db'
import { readAiConfig } from '../../ai/config'
import { ensurePlanned } from '../../db/roadmap'
import { getSettings } from '../../db/settings'
import { grade, loadQueue, undo as undoGrade, undoDepth, undoTarget } from '../../db/study'
import type { Card, Note, Settings } from '../../db/types'
import { setSessionDueCount } from '../../hooks/sessionDueCount'
import { useSettings } from '../../hooks/useLiveQuery'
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
  /** Shows the other face; flips back and forth without limit. */
  flip(): void
  rate(r: Rating): Promise<void>
  undo(): Promise<void>
  canUndo: boolean
  previews: Record<Rating, string>
  done: boolean
  nextLearningDue?: number
  /** New cards in scope that today's limits left out. */
  unseenNew: number
  reload(): Promise<void>
  /** The first queue load has not finished yet. */
  loading: boolean
}

interface Loaded {
  card?: Card
  note?: Note
  counts: QueueCounts
  nextLearningDue?: number
  unseenNew: number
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

/**
 * Today's study session (TK §7.3–7.6, spec §9 "chấm điểm phản hồi dưới 50 ms").
 *
 * A grade shows the next card at once from the queue already in memory (`rest`), and counts follow.
 * The write then runs in the background, in order
 * with other writes, and is followed by one queue rebuild that brings limits, counts, learning cards
 * falling due and the 4:00 rollover up to date without replacing the card on screen. The rebuild is
 * waited for instead when the known queue runs out (learn-ahead, done screen), and after undo.
 */
export function useStudySession(): StudySession {
  const settings = useSettings()
  const [loaded, setLoadedState] = useState<Loaded>()
  const loadedRef = useRef<Loaded>(undefined)
  const [flipped, setFlipped] = useState(false)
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
    (queue: Card[], notes: Map<string, Note>, newIds: ReadonlySet<string>, s: Settings, now: number, extra: Pick<Loaded, 'canUndo' | 'nextLearningDue' | 'unseenNew'>) => {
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
    },
    [setLoaded],
  )

  /**
   * Rebuilds the queue from the DB, after the pending writes. `reconcile` keeps the card on screen (and
   * its flipped state) when it is still in the queue; otherwise the queue head is shown, or `focus` when it
   * is in the queue (the card "Quay lại thẻ trước" put back: the rebuilt queue may order it elsewhere).
   */
  const load = useCallback(
    async (mode: 'replace' | 'reconcile', focus?: string) => {
      const seq = ++loadSeq.current
      await writes.current
      const d = getDb()
      const s = await getSettings(d)
      const now = Date.now()
      // Lộ trình học: one deck on its own gets today's plan first (the first load of the day makes it).
      if (s.selectedDeckIds.length === 1) await ensurePlanned(d, s.selectedDeckIds[0], now, s, readAiConfig() !== null).catch(() => {})
      const { queue: built, nextLearningDue, notes, newIds, unseenNew } = await loadQueue(d, {
        deckIds: s.selectedDeckIds,
        now,
        settings: s,
      })
      if (seq !== loadSeq.current) return // a newer load or grade started meanwhile
      const queue = focus ? withFirst(built, focus) : built
      const extra = { canUndo: undoDepth() > 0, nextLearningDue, unseenNew }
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

  const reload = useCallback((focus?: string) => load('replace', focus), [load])

  const backgroundReload = useCallback(() => {
    reload().catch(() => toast.show({ message: 'Không tải được thẻ cần học. Hãy tải lại trang.' }))
  }, [reload])

  // The deck selection decides the queue.
  const scope = settings && JSON.stringify(settings.selectedDeckIds)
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
  // `work` may name the card to show first after the reload (undo: the card it put back).
  const exclusive = useCallback(
    async (work: () => Promise<string | undefined | void>, failure: string, turn: number | undefined) => {
      if (busy.current || turn !== currentTurn.current) return
      busy.current = true
      currentTurn.current = 0
      loadSeq.current++ // drop the rebuild of an earlier grade still in flight
      let focus: string | undefined
      try {
        focus = (await enqueue(work)) ?? undefined
      } catch {
        toast.show({ message: failure })
      }
      try {
        await reload(focus) // also after a failure, so the card gets a fresh turn and can be graded again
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

  const rate = useCallback(
    async (r: Rating) => {
      const current = loadedRef.current
      if (busy.current || turn !== currentTurn.current || !current?.card) return
      const graded = current.card
      const now = Date.now()
      const gradeIt = async () => {
        // Graded elsewhere since it was shown (another tab): nothing is written, and the rebuild that follows
        // every grade brings the queue up to date.
        await grade(getDb(), graded.id, r, {
          now,
          durationMs: Math.min(Math.max(0, now - current.shownAt), MAX_DURATION_MS),
          expectReps: graded.fsrs.reps,
        })
      }
      const failure = 'Không lưu được lượt chấm. Hãy thử lại.'

      const rest = current.rest
      const next = rest[0]
      if (!next || !current.notes.has(next.noteId)) return exclusive(gradeIt, failure, turn)

      // Show the next card now; loads that started before this grade are stale.
      loadSeq.current++
      show(rest, current.notes, current.newIds, current.settings, now, {
        canUndo: true,
        nextLearningDue: current.nextLearningDue,
        unseenNew: current.unseenNew,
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
    [exclusive, enqueue, load, reload, show, turn],
  )

  // "Quay lại thẻ trước": the last grade is undone and that card comes back, front up, to be graded again.
  const undo = useCallback(
    () =>
      exclusive(async () => {
        const d = getDb()
        const back = undoTarget(d)
        return (await undoGrade(d)) ? back : undefined
      }, 'Không quay lại được thẻ trước. Hãy thử lại.', turn),
    [exclusive, turn],
  )

  const flip = useCallback(() => setFlipped((f) => !f), [])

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
    done,
    nextLearningDue: loaded?.nextLearningDue,
    unseenNew: loaded?.unseenNew ?? 0,
    reload,
    loading: loaded === undefined,
  }
}

/** `queue` with the card `id` moved to the front, when it is there. */
function withFirst(queue: Card[], id: string): Card[] {
  const i = queue.findIndex((c) => c.id === id)
  return i <= 0 ? queue : [queue[i], ...queue.slice(0, i), ...queue.slice(i + 1)]
}
