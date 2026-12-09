import {
  createEmptyCard,
  fsrs,
  type Card as FsrsCard,
  type Grade,
  type ReviewLog as FsrsLog,
  type State,
  type StepUnit,
} from 'ts-fsrs'
import type { Settings, StoredFsrsCard, StoredFsrsLog } from '../../db/types'

export type Rating = 1 | 2 | 3 | 4

export const DEFAULT_LEARNING_STEPS: StepUnit[] = ['1m', '10m']
export const DEFAULT_RELEARNING_STEPS: StepUnit[] = ['10m']

const STEP_RE = /^\d+(\.\d+)?[mhd]$/

/** Validates step strings; null when empty or any entry is invalid. */
export function parseSteps(steps: string[]): StepUnit[] | null {
  if (steps.length === 0) return null
  const out: StepUnit[] = []
  for (const raw of steps) {
    const t = raw.trim()
    if (!STEP_RE.test(t) || !(parseFloat(t) > 0)) return null
    out.push(t as StepUnit)
  }
  return out
}

export interface Scheduler {
  newCard(now: number): StoredFsrsCard
  next(
    card: StoredFsrsCard,
    now: number,
    rating: Rating,
  ): { card: StoredFsrsCard; log: StoredFsrsLog }
  /** Due time (epoch ms) for each possible rating. */
  preview(card: StoredFsrsCard, now: number): Record<Rating, number>
}

export function toFsrsCard(c: StoredFsrsCard): FsrsCard {
  const { due, last_review, state, ...rest } = c
  const card = { ...rest, due: new Date(due), state: state as State } as FsrsCard
  if (last_review !== undefined) card.last_review = new Date(last_review)
  return card
}

export function fromFsrsCard(c: FsrsCard): StoredFsrsCard {
  const out: StoredFsrsCard = {
    due: c.due.getTime(),
    stability: c.stability,
    difficulty: c.difficulty,
    scheduled_days: c.scheduled_days,
    learning_steps: c.learning_steps,
    reps: c.reps,
    lapses: c.lapses,
    state: c.state as StoredFsrsCard['state'],
  }
  if (c.last_review) out.last_review = c.last_review.getTime()
  return out
}

export function fromFsrsLog(l: FsrsLog): StoredFsrsLog {
  return {
    rating: l.rating as Rating,
    state: l.state as StoredFsrsLog['state'],
    due: l.due.getTime(),
    stability: l.stability,
    difficulty: l.difficulty,
    scheduled_days: l.scheduled_days,
    learning_steps: l.learning_steps,
    review: l.review.getTime(),
  }
}

export function createScheduler(
  s: Pick<
    Settings,
    'desiredRetention' | 'maximumInterval' | 'enableFuzz' | 'learningSteps' | 'relearningSteps'
  >,
): Scheduler {
  const f = fsrs({
    request_retention: s.desiredRetention,
    maximum_interval: s.maximumInterval,
    enable_fuzz: s.enableFuzz,
    learning_steps: parseSteps(s.learningSteps) ?? DEFAULT_LEARNING_STEPS,
    relearning_steps: parseSteps(s.relearningSteps) ?? DEFAULT_RELEARNING_STEPS,
  })
  return {
    newCard: (now) => fromFsrsCard(createEmptyCard(new Date(now))),
    next(card, now, rating) {
      const r = f.next(toFsrsCard(card), new Date(now), rating as Grade)
      return { card: fromFsrsCard(r.card), log: fromFsrsLog(r.log) }
    },
    preview(card, now) {
      const r = f.repeat(toFsrsCard(card), new Date(now))
      return {
        1: r[1].card.due.getTime(),
        2: r[2].card.due.getTime(),
        3: r[3].card.due.getTime(),
        4: r[4].card.due.getTime(),
      }
    },
  }
}
