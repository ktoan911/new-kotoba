import type { KotobaDB } from './db'
import type { Deck, NoteUsage, Settings } from './types'
import { deckTreeIds } from '../lib/decks'
import { dayKey, dayStart, nextDayStart } from '../lib/srs/day'
import {
  BATCH_MAX,
  BATCH_MIN,
  decidePlanDay,
  PLAN_HISTORY,
  PLAN_RULES,
  planFinished,
  planSteps,
  type PlanDay,
  type PlanStep,
  type Roadmap,
  type WordState,
} from '../lib/roadmap'

/** Today's plan of a deck, where it stands, and the deck's words as the plan sees them. */
export interface RoadmapView {
  deck: Deck
  plan: PlanDay
  steps: PlanStep[]
  finished: boolean
  words: WordState[]
  batch: number
  /** the plan's day number: finished days before today, plus one */
  dayNumber: number
}

/**
 * New words per learning day: the plan's own setting, else what Học would give without a plan (the deck's
 * "Từ mới mỗi ngày", never above the global one). 0 is allowed there: no new words.
 */
export function roadmapBatch(deck: Deck, settings: Settings): number {
  if (deck.roadmap?.batch !== undefined) return Math.min(BATCH_MAX, Math.max(BATCH_MIN, Math.round(deck.roadmap.batch) || BATCH_MIN))
  const n = Math.min(deck.newPerDay ?? settings.newPerDay, settings.newPerDay)
  return Math.min(BATCH_MAX, Math.max(0, Math.round(n) || 0))
}

/**
 * The deck follows a plan: every deck does, unless the learner turned it off. "Chỉ học từ gắn sao" wins while
 * it lasts: that is a choice for these days.
 */
export function roadmapActive(deck: Deck | undefined, now: number): deck is Deck {
  return !!deck && !deck.roadmap?.off && !(deck.starredOnlyUntil !== undefined && deck.starredOnlyUntil > now)
}

/**
 * The one deck Học studies, if it studies one: the only deck selected, or, with "Tất cả các tập", the only
 * top-level deck. Two decks or more: none (no Lộ trình, the usual limits).
 */
export function roadmapDeckId(decks: readonly Deck[], selected: readonly string[]): string | undefined {
  if (selected.length === 1) return decks.some((x) => x.id === selected[0]) ? selected[0] : undefined
  if (selected.length > 1) return undefined
  const ids = new Set(decks.map((x) => x.id))
  const roots = decks.filter((x) => !x.archived && (x.parentId === undefined || !ids.has(x.parentId)))
  return roots.length === 1 ? roots[0].id : undefined
}

/** Start of the study day `key` ("YYYY-MM-DD"). */
function keyStart(key: string, dayStartsAt: number): number {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d, dayStartsAt).getTime()
}

interface DeckState {
  words: WordState[]
  dueReviews: number
}

/** The deck's words (subdecks included, suspended ones left out) and cards due today. */
async function deckState(d: KotobaDB, deck: Deck, now: number, settings: Settings): Promise<DeckState> {
  const decks = await d.decks.toArray()
  const ids = [...deckTreeIds(decks, deck.id)]
  const notes = (await d.notes.where('deckId').anyOf(ids).toArray()).sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1))
  const cards = await d.cards.where('noteId').anyOf(notes.map((n) => n.id)).toArray()
  const dayEnd = nextDayStart(now, settings.dayStartsAt)
  const first = new Map<string, number>()
  await d.reviewLogs
    .where('cardId')
    .anyOf(cards.map((c) => c.id))
    .each((l) => {
      if (l.mode !== 'srs') return
      const f = first.get(l.cardId)
      if (f === undefined || l.reviewedAt < f) first.set(l.cardId, l.reviewedAt)
    })
  const cardOf = new Map(cards.map((c) => [c.noteId, c]))
  const words: WordState[] = []
  let dueReviews = 0
  for (const n of notes) {
    const c = cardOf.get(n.id)
    if (!c || c.suspended) continue
    const learnt = c.fsrs.state !== 0
    if (learnt && c.fsrs.due < dayEnd && !(c.buriedUntil !== undefined && c.buriedUntil > now)) dueReviews++
    const u = n.usage
    words.push({
      id: n.id,
      // A word answered before logs were kept (or whose logs were deleted) counts from its last answer.
      learnedAt: learnt ? (first.get(c.id) ?? c.fsrs.last_review ?? 0) : undefined,
      sentence: u?.sentence ?? 0,
      kaiwa: u?.kaiwa ?? 0,
      sentenceAt: u?.sentenceAt,
      kaiwaAt: u?.kaiwaAt,
      mature: c.fsrs.state === 2 && c.fsrs.scheduled_days >= 21,
    })
  }
  return { words, dueReviews }
}

/**
 * Today's plan for a deck studied on its own, planning it on the first call of the day: the last planned day
 * is first marked done if everything it asked was done since (late counts), then today is decided from where
 * the deck stands. A plan an older version made for today is made again with the current rules, the words
 * already learnt from it counting towards today's batch. Null when the deck is gone or its plan is off.
 */
export async function ensureTodayPlan(d: KotobaDB, deckId: string, now: number, settings: Settings, practice = true): Promise<RoadmapView | null> {
  return d.transaction('rw', [d.decks, d.notes, d.cards, d.reviewLogs], async () => {
    const deck = await d.decks.get(deckId)
    if (!roadmapActive(deck, now)) return null
    const state = await deckState(d, deck, now, settings)
    const today = dayKey(now, settings.dayStartsAt)
    const todayStart = dayStart(now, settings.dayStartsAt)
    const batch = roadmapBatch(deck, settings)
    const byId = new Map(state.words.map((w) => [w.id, w]))
    const days = [...(deck.roadmap?.days ?? [])]
    let changed = false
    let plan = days.at(-1)
    if (plan?.day !== today || plan.rules !== PLAN_RULES) {
      const learntToday = plan?.day === today ? plan.newIds.filter((id) => byId.get(id)?.learnedAt !== undefined) : []
      const last = days.at(-1)
      if (last && last.day !== today && !last.done) {
        // Reviews of a past day cannot be told any more: the steps with words decide.
        const since = keyStart(last.day, settings.dayStartsAt)
        if (planFinished(planSteps(last, { dueReviews: 0, words: byId, since }))) days[days.length - 1] = { ...last, done: true }
      }
      plan = decidePlanDay({ today, todayStart, days, words: state.words, batch: Math.max(0, batch - learntToday.length), practice })
      if (learntToday.length > 0) plan = { ...plan, kind: 'hoc', newIds: [...learntToday, ...plan.newIds], reason: 'Học từ mới.' }
      if (last?.day === today) days.pop()
      days.push(plan)
      changed = true
    }
    const steps = planSteps(plan, { dueReviews: state.dueReviews, words: byId, since: todayStart })
    const finished = planFinished(steps)
    if (finished && !plan.done) {
      plan = { ...plan, done: true }
      days[days.length - 1] = plan
      changed = true
    }
    const roadmap: Roadmap = { ...(deck.roadmap ?? {}), days: days.slice(-PLAN_HISTORY) }
    if (changed) await d.decks.update(deckId, { roadmap })
    return {
      deck: { ...deck, roadmap },
      plan,
      steps,
      finished,
      words: state.words,
      batch,
      dayNumber: days.filter((x) => x.done && x !== plan).length + 1,
    }
  })
}

/**
 * The new words today's plan gives Học, when exactly one deck is selected and it follows a plan planned
 * today (Học plans the day with `ensureTodayPlan` before it loads); undefined otherwise: the usual limits.
 * Pure, so the queue can call it inside its read transaction (and the live count of the badge).
 */
export function todaysPlanNew(decks: readonly Deck[], deckIds: readonly string[], now: number, dayStartsAt: number): ReadonlySet<string> | undefined {
  const id = roadmapDeckId(decks, deckIds)
  const deck = id === undefined ? undefined : decks.find((x) => x.id === id)
  if (!roadmapActive(deck, now)) return undefined
  const last = deck.roadmap?.days.at(-1)
  return last?.day === dayKey(now, dayStartsAt) ? new Set(last.newIds) : undefined
}

/** Turns a deck's plan off or on again, or sets its new words per learning day. */
export async function setRoadmapOptions(d: KotobaDB, deckId: string, patch: { off?: boolean; batch?: number }): Promise<void> {
  await d.transaction('rw', d.decks, async () => {
    const deck = await d.decks.get(deckId)
    if (!deck) throw new Error('Không tìm thấy tập.')
    const roadmap: Roadmap = { ...(deck.roadmap ?? { days: [] }) }
    if (patch.off !== undefined) {
      if (patch.off) roadmap.off = true
      else delete roadmap.off
    }
    if (patch.batch !== undefined) roadmap.batch = Math.min(BATCH_MAX, Math.max(BATCH_MIN, Math.round(patch.batch)))
    // A plan already made for today keeps its words; the new number applies from the next day planned.
    await d.decks.update(deckId, { roadmap })
  })
}

/** The learner used these words themselves: in a sentence (Đặt câu) or in a conversation (Nhập vai). */
export async function recordUse(d: KotobaDB, noteIds: readonly string[], kind: 'sentence' | 'kaiwa', now = Date.now()): Promise<void> {
  if (noteIds.length === 0) return
  await d.notes
    .where('id')
    .anyOf([...new Set(noteIds)])
    .modify((n) => {
      const u: NoteUsage = { sentence: 0, kaiwa: 0, ...n.usage }
      if (kind === 'sentence') {
        u.sentence++
        u.sentenceAt = now
      } else {
        u.kaiwa++
        u.kaiwaAt = now
      }
      n.usage = u
    })
}

/** Makes today's plan if the deck follows one and today is not planned yet (cheap once it is). */
export async function ensurePlanned(d: KotobaDB, deckId: string, now: number, settings: Settings, practice = true): Promise<void> {
  const deck = await d.decks.get(deckId)
  if (!roadmapActive(deck, now)) return
  const last = deck.roadmap?.days.at(-1)
  if (last?.day === dayKey(now, settings.dayStartsAt) && last.rules === PLAN_RULES) return
  await ensureTodayPlan(d, deckId, now, settings, practice)
}

/** `ensurePlanned` for the deck Học studies (see `roadmapDeckId`), if it studies one. */
export async function ensurePlannedForScope(d: KotobaDB, selected: readonly string[], now: number, settings: Settings, practice = true): Promise<void> {
  const id = roadmapDeckId(await d.decks.toArray(), selected)
  if (id !== undefined) await ensurePlanned(d, id, now, settings, practice)
}

/** What the Lộ trình screens show for a deck: today's plan once it is planned, and where every word stands. */
export interface RoadmapRead {
  deck: Deck
  /** the deck follows a plan (started, not off, not in "Chỉ học từ gắn sao") */
  active: boolean
  /** today's plan, once planned (Học or the panel plans it on the day's first visit) */
  plan?: PlanDay
  steps: PlanStep[]
  finished: boolean
  words: WordState[]
  batch: number
  dayNumber: number
  dueReviews: number
}

/** Read-only view of a deck's plan, for a live query; null when the deck is gone. */
export function readRoadmap(d: KotobaDB, deckId: string, now: number, settings: Settings): Promise<RoadmapRead | null> {
  return d.transaction('r', [d.decks, d.notes, d.cards, d.reviewLogs], async () => {
    const deck = await d.decks.get(deckId)
    if (!deck) return null
    const state = await deckState(d, deck, now, settings)
    const active = roadmapActive(deck, now)
    const days = deck.roadmap?.days ?? []
    const last = days.at(-1)
    const plan = active && last?.day === dayKey(now, settings.dayStartsAt) ? last : undefined
    const byId = new Map(state.words.map((w) => [w.id, w]))
    const steps = plan ? planSteps(plan, { dueReviews: state.dueReviews, words: byId, since: dayStart(now, settings.dayStartsAt) }) : []
    return {
      deck,
      active,
      plan,
      steps,
      finished: plan ? planFinished(steps) : false,
      words: state.words,
      batch: roadmapBatch(deck, settings),
      dayNumber: days.filter((x) => x.done && x !== plan).length + 1,
      dueReviews: state.dueReviews,
    }
  })
}

/** Marks today's plan done once everything it asked is done (the panel calls it; idempotent). */
export async function markTodayDone(d: KotobaDB, deckId: string, day: string): Promise<void> {
  await d.transaction('rw', d.decks, async () => {
    const deck = await d.decks.get(deckId)
    const days = deck?.roadmap?.days
    const last = days?.at(-1)
    if (!deck?.roadmap || !days || !last || last.day !== day || last.done) return
    await d.decks.update(deckId, { roadmap: { ...deck.roadmap, days: [...days.slice(0, -1), { ...last, done: true }] } })
  })
}
