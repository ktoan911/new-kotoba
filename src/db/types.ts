export type CardKind = 'recognize' | 'recall' | 'reading' | 'cloze' | 'listen' | 'kanjiReadings'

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

export interface Note {
  id: string
  deckId: string
  word: string
  reading: string
  readingDotted?: string
  meaning: string
  hanviet?: string
  pos?: string
  jlpt?: 'N5' | 'N4' | 'N3' | 'N2' | 'N1'
  tags: string[]
  examples: { jp: string; reading?: string; vi?: string }[]
  mnemonic?: string
  soundAlike?: string
  /** data URL */
  image?: string
  pitch?: number[]
  createdAt: number
  updatedAt: number
}

export interface Card {
  id: string
  noteId: string
  kind: CardKind
  fsrs: StoredFsrsCard
  suspended: boolean
  buriedUntil?: number
  unlockedAt?: number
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
  archived: boolean
  createdAt: number
}

export interface KanjiNote {
  char: string
  keyword?: string
  story?: string
  readings?: string[]
}

export interface ConfusionPair {
  a: string
  b: string
  count: number
  lastAt: number
}

export interface Settings {
  newPerDay: number
  maxReviewsPerDay: number
  desiredRetention: number
  learningSteps: string[]
  relearningSteps: string[]
  dayStartsAt: number
  enabledKinds: CardKind[]
  reminderTime: string
  autoPlayAudio: boolean
  showHanviet: boolean
  furiganaMode: 'auto' | 'always' | 'never'
  minDailyGoal: number
  streakFreezesPerWeek: number
  theme: 'auto' | 'light' | 'dark'
  maximumInterval: number
  enableFuzz: boolean
  speechRate: number
  leechAutoSuspend: boolean
  studyMode: 'flip' | 'type'
  cardDirection: 'ja-vi' | 'vi-ja' | 'mixed'
  selectedDeckIds: string[]
  notificationsEnabled: boolean
}

export interface MetaRow {
  key: string
  value: unknown
}
