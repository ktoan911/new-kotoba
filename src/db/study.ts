import type { KotobaDB } from './db'
import { todaysPlanNew } from './roadmap'
import { getMeta, getSettings, setMeta } from './settings'
import type { Card, Note, ReviewLog, Settings } from './types'
import { newId } from '../lib/ids'
import { dayKey, dayStart, nextDayStart } from '../lib/srs/day'
import { createScheduler, type Rating } from '../lib/srs/fsrs'
import { buildQueue, type NoteRef, type QueueResult } from '../lib/srs/queue'

/** Study session data layer: queue loading, grading, undo (TK §7.3–7.6). One card per note. */

const LEECH_SUSPEND_LAPSES = 8

interface UndoEntry {
  db: KotobaDB
  cardBefore: Card
  logId: string
}

/** In-memory undo stack; lost on page reload (TK §7.5). Entries all belong to one db. */
let undoStack: UndoEntry[] = []

const extraNewKey = (now: number, dayStartsAt: number) => `extraNew:${dayKey(now, dayStartsAt)}`

/** How many cards at the head of the queue come with their full note (the session shows them in turn). */
export const HEAD_NOTES = 20

/**
 * Today's queue. Notes are not read for the queue itself: deck and age come from the `[deckId+createdAt]`
 * index (keys only, so the faces and images are never loaded), and only the notes of the first
 * `HEAD_NOTES` cards are fetched, for display.
 *
 * `settings` may be passed in when the caller already read them. A live query must do so: Dexie does
 * not observe the reads of this function's transaction if it first awaits `getSettings` here.
 */
export async function loadQueue(
  d: KotobaDB,
  opts: { deckIds: string[]; now?: number; settings?: Settings },
): Promise<QueueResult & { notes: Map<string, Note> }> {
  const now = opts.now ?? Date.now()
  const settings = opts.settings ?? (await getSettings(d))
  return d.transaction('r', d.cards, d.notes, d.decks, d.reviewLogs, d.meta, async () => {
    const [cards, noteKeys, noteIds, decks, logsToday, extraNew, starred] = await Promise.all([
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
      // The index holds starred notes only.
      d.notes.where('starredAt').above(0).primaryKeys(),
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
      starred: new Set(starred as string[]),
      // Lộ trình học: one deck on its own follows today's plan for new words (two decks or more: the usual limits).
      planNew: todaysPlanNew(decks, opts.deckIds, now, settings.dayStartsAt),
    })
    const headIds = [...new Set(result.queue.slice(0, HEAD_NOTES).map((c) => c.noteId))]
    const notes = new Map<string, Note>()
    for (const n of await d.notes.bulkGet(headIds)) if (n) notes.set(n.id, n)
    return { ...result, notes }
  })
}

/**
 * Grades a card. `expectReps` is the card's `fsrs.reps` as it was shown: when the stored card has moved on since
 * (graded meanwhile in another tab, or synced from another device), nothing is written and the result is false,
 * so one showing of a card is never graded twice.
 */
export async function grade(
  d: KotobaDB,
  cardId: string,
  rating: Rating,
  opts: { now?: number; durationMs: number; expectReps?: number },
): Promise<boolean> {
  const now = opts.now ?? Date.now()
  const entry = await d.transaction('rw', d.cards, d.notes, d.reviewLogs, d.meta, async () => {
    const settings = await getSettings(d)
    const card = await d.cards.get(cardId)
    if (!card) throw new Error('Không tìm thấy thẻ cần chấm.')
    if (opts.expectReps !== undefined && card.fsrs.reps !== opts.expectReps) return undefined
    const note = await d.notes.get(card.noteId)
    if (!note) throw new Error('Không tìm thấy từ của thẻ này.')
    // Same rule as buildQueue's new group: the card is still New (logs are ignored).
    const newNote = card.fsrs.state === 0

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
    await d.reviewLogs.add(log)
    return { db: d, cardBefore: card, logId: log.id }
  })
  if (!entry) return false
  if (undoStack.some((e) => e.db !== d)) undoStack = []
  undoStack.push(entry)
  return true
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
      await d.reviewLogs.delete(entry.logId)
    })
  } catch (e) {
    undoStack.push(entry)
    throw e
  }
  return true
}

/** The card the next `undo` on `d` puts back, if any. */
export function undoTarget(d: KotobaDB): string | undefined {
  const entry = undoStack.at(-1)
  return entry && entry.db === d ? entry.cardBefore.id : undefined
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
