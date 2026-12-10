import Dexie from 'dexie'

/**
 * Phase-1 data (DB version 2, backup format 1) for the upgrade and restore tests: two decks, a readings
 * block, a full word with examples and an image, a word missing its meaning, several cards per note with
 * logs on each, kanjiNotes and confusionPairs rows, and settings with the keys phase 1.5 removed.
 */

const NOW = new Date('2026-12-10T10:00:00+07:00').getTime()

const fsrs = (reps: number, state: 0 | 1 | 2 | 3) => ({
  due: NOW + reps * 86_400_000,
  stability: reps,
  difficulty: 5,
  scheduled_days: reps,
  learning_steps: 0,
  reps,
  lapses: 0,
  state,
  ...(reps > 0 ? { last_review: NOW - 1000 } : {}),
})

const log = (id: string, cardId: string, deckId: string, reviewedAt: number) => ({
  id,
  cardId,
  rating: 3,
  reviewedAt,
  durationMs: 3000,
  mode: 'srs',
  fsrsLog: { rating: 3, state: 0, due: reviewedAt, stability: 0, difficulty: 0, scheduled_days: 0, learning_steps: 0, review: reviewedAt },
  newNote: false,
  deckId,
})

export interface Phase1Rows {
  decks: Record<string, unknown>[]
  notes: Record<string, unknown>[]
  cards: Record<string, unknown>[]
  reviewLogs: Record<string, unknown>[]
  kanjiNotes: Record<string, unknown>[]
  confusionPairs: Record<string, unknown>[]
  meta: { key: string; value: unknown }[]
}

export function phase1Rows(): Phase1Rows {
  return {
    decks: [
      { id: 'd1', name: 'Bài 1', archived: false, createdAt: NOW },
      { id: 'd2', name: 'Bài 2', parentId: 'd1', archived: false, createdAt: NOW },
    ],
    notes: [
      {
        id: 'n1',
        deckId: 'd1',
        word: '抱',
        reading: 'かかえる、だく',
        readingDotted: 'かか.える、だ.く',
        meaning: 'Cách đọc: かか.える、だ.く',
        tags: [],
        examples: [],
        createdAt: NOW,
        updatedAt: NOW,
      },
      {
        id: 'n2',
        deckId: 'd1',
        word: '勉強',
        reading: 'べんきょう',
        meaning: 'học tập',
        hanviet: 'MIỄN CƯỜNG',
        pos: 'danh từ',
        jlpt: 'N5',
        tags: ['bài 1'],
        examples: [{ jp: '毎日勉強します。', reading: 'まいにちべんきょうします。', vi: 'Ngày nào cũng học.' }, { jp: '勉強中。' }],
        mnemonic: 'Gắng sức mà học',
        image: 'data:image/png;base64,AAAA',
        pitch: [0],
        createdAt: NOW + 1,
        updatedAt: NOW + 1,
      },
      { id: 'n3', deckId: 'd2', word: '水', reading: 'みず', tags: ['x'], examples: [], createdAt: NOW + 2, updatedAt: NOW + 2 },
    ],
    cards: [
      { id: 'c1', noteId: 'n1', kind: 'kanjiReadings', fsrs: fsrs(3, 2), suspended: false },
      { id: 'c2a', noteId: 'n2', kind: 'recognize', fsrs: fsrs(2, 2), suspended: true, buriedUntil: NOW + 5 },
      { id: 'c2b', noteId: 'n2', kind: 'recall', fsrs: fsrs(5, 2), suspended: false },
      { id: 'c3a', noteId: 'n3', kind: 'recognize', fsrs: fsrs(0, 0), suspended: false },
      { id: 'c3b', noteId: 'n3', kind: 'recall', fsrs: fsrs(1, 1), suspended: false, unlockedAt: NOW },
    ],
    reviewLogs: [
      log('l1', 'c1', 'd1', NOW - 5000),
      log('l2', 'c2a', 'd1', NOW - 4000),
      log('l3', 'c2b', 'd1', NOW - 3000),
      log('l4', 'c2b', 'd1', NOW - 2000),
      log('l5', 'c3a', 'd2', NOW - 1500),
      log('l6', 'c3b', 'd2', NOW - 1000),
    ],
    kanjiNotes: [{ char: '抱', keyword: 'ôm', readings: ['かか.える', 'だ.く'] }],
    confusionPairs: [{ a: '水', b: '氷', count: 2, lastAt: NOW }],
    meta: [
      {
        key: 'settings',
        value: {
          newPerDay: 7,
          theme: 'dark',
          enabledKinds: ['recognize'],
          autoPlayAudio: true,
          showHanviet: false,
          furiganaMode: 'never',
          studyMode: 'type',
          cardDirection: 'vi-ja',
          streakFreezesPerWeek: 2,
        },
      },
      { key: 'extraNew:2026-12-10', value: 5 },
    ],
  }
}

/** The phase-1 schema, verbatim: version 1, then version 2 adding `[deckId+createdAt]`. */
const STORES_V1 = {
  decks: 'id, parentId, name',
  notes: 'id, deckId, [word+reading], updatedAt, *tags, jlpt',
  cards: 'id, noteId, kind, fsrs.due, fsrs.state, suspended',
  reviewLogs: 'id, cardId, reviewedAt, mode, deckId',
  kanjiNotes: 'char',
  confusionPairs: '[a+b]',
  meta: 'key',
}

/** Writes `rows` into a phase-1 (version 2) IndexedDB database called `name`, then closes it. */
export async function writePhase1Db(name: string, rows: Phase1Rows): Promise<void> {
  const old = new Dexie(name)
  old.version(1).stores(STORES_V1)
  old.version(2).stores({ ...STORES_V1, notes: 'id, deckId, [word+reading], updatedAt, *tags, jlpt, [deckId+createdAt]' })
  await old.open()
  for (const [table, list] of Object.entries(rows)) await old.table(table).bulkAdd(list)
  old.close()
}

/** A phase-1 backup file (format 1) of `rows`. */
export function phase1Backup(rows: Phase1Rows): Record<string, unknown> {
  return { app: 'kotoba', kind: 'backup', schemaVersion: 1, exportedAt: NOW, ...rows }
}
