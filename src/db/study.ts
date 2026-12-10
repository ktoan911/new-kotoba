import type { KotobaDB } from './db'
import { getMeta, getSettings, setMeta } from './settings'
import type { Card, Note, ReviewLog, Settings } from './types'
import { newId } from '../lib/ids'
import { dayKey, dayStart, nextDayStart } from '../lib/srs/day'
import { createScheduler, type Rating } from '../lib/srs/fsrs'
import { buildQueue, type CardDirection, type NoteRef, type QueueResult } from '../lib/srs/queue'

/** Study session data layer: queue loading, grading, sibling bury, undo (TK §7.3–7.6). */

const LEECH_SUSPEND_LAPSES = 8

interface UndoEntry {
  db: KotobaDB
  cardBefore: Card
  siblingsBefore: { id: string; buriedUntil?: number }[]
  logId: string
}

/** In-memory undo stack; lost on page reload (TK §7.5). Entries all belong to one db. */
let undoStack: UndoEntry[] = []

const extraNewKey = (now: number, dayStartsAt: number) => `extraNew:${dayKey(now, dayStartsAt)}`

const isLearning = (c: Card) => c.fsrs.state === 1 || c.fsrs.state === 3

/** How many cards at the head of the queue come with their full note (the session shows them in turn). */
export const HEAD_NOTES = 20

/**
 * Today's queue. Notes are not read for the queue itself: deck and age come from the `[deckId+createdAt]`
 * index (keys only, so images and examples are never loaded), and only the notes of the first
 * `HEAD_NOTES` cards are fetched, for display.
 *
 * `settings` may be passed in when the caller already read them. A live query must do so: Dexie does
 * not observe the reads of this function's transaction if it first awaits `getSettings` here.
 */
export async function loadQueue(
  d: KotobaDB,
  opts: { deckIds: string[]; direction: CardDirection; now?: number; settings?: Settings },
): Promise<QueueResult & { notes: Map<string, Note> }> {
  const now = opts.now ?? Date.now()
  const settings = opts.settings ?? (await getSettings(d))
  return d.transaction('r', d.cards, d.notes, d.decks, d.reviewLogs, d.meta, async () => {
    const [cards, noteKeys, noteIds, decks, logsToday, extraNew] = await Promise.all([
      d.cards.toArray(),
      // Same index, same transaction: keys and primary keys come in the same order.
      d.notes.orderBy('[deckId+createdAt]').keys(),
      d.notes.orderBy('[deckId+createdAt]').primaryKeys(),
      d.decks.toArray(),
      d.reviewLogs
        .where('reviewedAt')
        .between(dayStart(now, settings.dayStartsAt), nextDayStart(now, settings.dayStartsAt), true, false)
        .filter((l) => l.mode === 'srs')
        .toArray(),
      getMeta<unknown>(d, extraNewKey(now, settings.dayStartsAt)),
    ])
    const refs = new Map<string, NoteRef>()
    noteKeys.forEach((key, i) => {
      const [deckId, createdAt] = key as unknown as [string, number]
      const id = noteIds[i] as string
      refs.set(id, { id, deckId, createdAt })
    })
    const result = buildQueue({
      cards,
      notes: refs,
      decks,
      logsToday,
      settings,
      extraNew: typeof extraNew === 'number' && Number.isFinite(extraNew) ? extraNew : 0,
      now,
      deckIds: opts.deckIds,
      direction: opts.direction,
    })
    const headIds = [...new Set(result.queue.slice(0, HEAD_NOTES).map((c) => c.noteId))]
    const notes = new Map<string, Note>()
    for (const n of await d.notes.bulkGet(headIds)) if (n) notes.set(n.id, n)
    return { ...result, notes }
  })
}

export async function grade(
  d: KotobaDB,
  cardId: string,
  rating: Rating,
  opts: { now?: number; durationMs: number; typedAnswer?: string },
): Promise<void> {
  const now = opts.now ?? Date.now()
  const entry = await d.transaction('rw', d.cards, d.notes, d.reviewLogs, d.meta, async () => {
    const settings = await getSettings(d)
    const card = await d.cards.get(cardId)
    if (!card) throw new Error('Không tìm thấy thẻ cần chấm.')
    const note = await d.notes.get(card.noteId)
    if (!note) throw new Error('Không tìm thấy từ của thẻ này.')
    const noteCards = await d.cards.where('noteId').equals(card.noteId).toArray()
    // Same rule as buildQueue's new group: every card of the note is still New (logs are ignored).
    const newNote = noteCards.every((c) => c.fsrs.state === 0)

    const { card: fsrs, log: fsrsLog } = createScheduler(settings).next(card.fsrs, now, rating)
    // Suspend only on the lapse that reaches the threshold, so a manually unsuspended leech stays active.
    const leech =
      settings.leechAutoSuspend && fsrs.lapses > card.fsrs.lapses && fsrs.lapses >= LEECH_SUSPEND_LAPSES
    await d.cards.put({ ...card, fsrs, suspended: card.suspended || leech })

    const log: ReviewLog = {
      id: newId(),
      cardId,
      rating,
      reviewedAt: now,
      durationMs: opts.durationMs,
      mode: 'srs',
      fsrsLog,
      newNote,
      deckId: note.deckId,
    }
    if (opts.typedAnswer !== undefined) log.typedAnswer = opts.typedAnswer
    await d.reviewLogs.add(log)

    // Bury the note's other cards until tomorrow, except ones mid-way through their learning steps.
    const buryUntil = nextDayStart(now, settings.dayStartsAt)
    const siblingsBefore: UndoEntry['siblingsBefore'] = []
    for (const c of noteCards) {
      if (c.id === cardId || isLearning(c) || (c.buriedUntil ?? 0) >= buryUntil) continue
      siblingsBefore.push({ id: c.id, buriedUntil: c.buriedUntil })
      await d.cards.update(c.id, { buriedUntil: buryUntil })
    }
    return { db: d, cardBefore: card, siblingsBefore, logId: log.id }
  })
  if (undoStack.some((e) => e.db !== d)) undoStack = []
  undoStack.push(entry)
}

/** Reverts the latest grading on `d`; false when there is nothing to undo for this db. */
export async function undo(d: KotobaDB): Promise<boolean> {
  const entry = undoStack.at(-1)
  if (!entry || entry.db !== d) return false
  undoStack.pop()
  try {
    await d.transaction('rw', d.cards, d.reviewLogs, async () => {
      // Notes deleted since the grading stay deleted.
      if (await d.cards.get(entry.cardBefore.id)) await d.cards.put(entry.cardBefore)
      for (const s of entry.siblingsBefore) await d.cards.update(s.id, { buriedUntil: s.buriedUntil })
      await d.reviewLogs.delete(entry.logId)
    })
  } catch (e) {
    undoStack.push(entry)
    throw e
  }
  return true
}

export function undoDepth(): number {
  return undoStack.length
}

export function clearUndo(): void {
  undoStack = []
}

/** Raises today's new-word limits by `n` ("+5 từ mới hôm nay"), stored as `extraNew:<dayKey>`. */
export async function addExtraNew(d: KotobaDB, n: number, now = Date.now()): Promise<void> {
  const { dayStartsAt } = await getSettings(d)
  const key = extraNewKey(now, dayStartsAt)
  await d.transaction('rw', d.meta, async () => {
    await setMeta(d, key, ((await getMeta<number>(d, key)) ?? 0) + n)
  })
}
