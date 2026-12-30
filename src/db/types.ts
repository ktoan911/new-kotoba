import type { Roadmap } from '../lib/roadmap'
/** 0 New, 1 Learning, 2 Review, 3 Relearning */
export type FsrsState = 0 | 1 | 2 | 3

/** ts-fsrs 6 `Card`, dates stored as epoch ms. */
export interface StoredFsrsCard {
  due: number
  stability: number
  difficulty: number
  scheduled_days: number
  learning_steps: number
  reps: number
  lapses: number
  state: FsrsState
  last_review?: number
}

/** ts-fsrs 6 `ReviewLog`, dates stored as epoch ms. */
export interface StoredFsrsLog {
  rating: 1 | 2 | 3 | 4
  state: FsrsState
  due: number
  stability: number
  difficulty: number
  scheduled_days: number
  learning_steps: number
  review: number
}

/** A two-sided flash card's content: free text on each face (one study card per note). */
export interface Note {
  id: string
  deckId: string
  front: string
  back: string
  tags: string[]
  /** data URL, only on notes converted from phase 1 (shown under the back; no new uploads) */
  image?: string
  /** When the user starred the note (☆ on the card); absent when not starred. Stars belong to the note, so each deck has its own. */
  starredAt?: number
  /** Times the learner used the word themselves: in a sentence (Đặt câu), in a conversation (Nhập vai). */
  usage?: NoteUsage
  /** How the word did in Quiz (first answers only). */
  quiz?: NoteQuiz
  /** Who added the note: 'agent' for the app hub's assistant (api/_lib/agent.ts); absent when the learner did. */
  source?: 'agent'
  createdAt: number
  updatedAt: number
}

export interface NoteUsage {
  sentence: number
  kaiwa: number
  sentenceAt?: number
  kaiwaAt?: number
}

export interface NoteQuiz {
  right: number
  wrong: number
  /** right answers on different days since the last miss: 0 after a miss */
  streak: number
  /** when it was last asked */
  at: number
}

export interface Card {
  id: string
  noteId: string
  fsrs: StoredFsrsCard
  suspended: boolean
  buriedUntil?: number
}

export interface ReviewLog {
  id: string
  cardId: string
  rating: 1 | 2 | 3 | 4
  reviewedAt: number
  durationMs: number
  mode: 'srs' | 'practice'
  typedAnswer?: string
  fsrsLog: StoredFsrsLog
  /** true when this grading introduced a new word (note) */
  newNote?: boolean
  /** deck of the note at grading time, for per-deck limits */
  deckId: string
}

export interface Deck {
  id: string
  name: string
  parentId?: string
  description?: string
  color?: string
  newPerDay?: number
  /** "Chỉ học từ gắn sao": until this time (a study-day start), Học and Lật thẻ show only the starred notes of this deck and its subdecks. */
  starredOnlyUntil?: number
  /** Lộ trình học: the plan for the days this deck is studied on its own (see lib/roadmap). */
  roadmap?: Roadmap
  archived: boolean
  createdAt: number
}

export interface Settings {
  newPerDay: number
  maxReviewsPerDay: number
  desiredRetention: number
  learningSteps: string[]
  relearningSteps: string[]
  dayStartsAt: number
  reminderTime: string
  minDailyGoal: number
  theme: 'auto' | 'light' | 'dark'
  maximumInterval: number
  enableFuzz: boolean
  speechRate: number
  leechAutoSuspend: boolean
  /** Show the back of the card first (display only; the schedule is the same). */
  showBackFirst: boolean
  /** Mix the order of the day's reviews (the same order all day); new words keep their order. */
  shuffleReviews: boolean
  selectedDeckIds: string[]
  notificationsEnabled: boolean
}

export interface MetaRow {
  key: string
  value: unknown
}
