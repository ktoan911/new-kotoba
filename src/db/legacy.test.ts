import { describe, expect, it } from 'vitest'
import { legacyToFlash, migrateLegacy, pickKeptCard, type LegacyCard, type LegacyNote } from './legacy'
import type { ReviewLog, StoredFsrsCard } from './types'

const fsrs = (reps: number, over: Partial<StoredFsrsCard> = {}): StoredFsrsCard => ({
  due: 1000,
  stability: reps,
  difficulty: 5,
  scheduled_days: 0,
  learning_steps: 0,
  reps,
  lapses: 0,
  state: reps > 0 ? 2 : 0,
  ...over,
})

const card = (id: string, noteId: string, kind: string | undefined, reps: number, over: Partial<LegacyCard> = {}): LegacyCard => ({
  id,
  noteId,
  ...(kind === undefined ? {} : { kind }),
  fsrs: fsrs(reps),
  suspended: false,
  ...over,
})

const log = (id: string, cardId: string): ReviewLog => ({
  id,
  cardId,
  rating: 3,
  reviewedAt: 5,
  durationMs: 1000,
  mode: 'srs',
  fsrsLog: { rating: 3, state: 0, due: 1, stability: 0, difficulty: 0, scheduled_days: 0, learning_steps: 0, review: 5 },
  deckId: 'd1',
})

const FULL: LegacyNote = {
  id: 'n1',
  deckId: 'd1',
  word: '勉強',
  reading: 'べんきょう',
  readingDotted: 'べん.きょう',
  meaning: 'học tập',
  hanviet: 'MIỄN CƯỜNG',
  pos: 'danh từ',
  jlpt: 'N5',
  tags: ['bài 1'],
  examples: [
    { jp: '毎日勉強します。', reading: 'まいにちべんきょうします。', vi: 'Ngày nào cũng học.' },
    { jp: '勉強が好き。' },
    { jp: '勉強中。', vi: 'Đang học.' },
  ],
  mnemonic: 'Gắng sức mà học',
  soundAlike: 'ben kyô',
  image: 'data:image/png;base64,AAAA',
  pitch: [0],
  createdAt: 10,
  updatedAt: 20,
}

describe('legacyToFlash', () => {
  it('front is the word; back holds reading, hanviet, meaning, examples, mnemonic, sound-alike in order', () => {
    expect(legacyToFlash(FULL)).toEqual({
      id: 'n1',
      deckId: 'd1',
      front: '勉強',
      back: [
        'べんきょう',
        'MIỄN CƯỜNG',
        'học tập',
        '毎日勉強します。 (まいにちべんきょうします。) — Ngày nào cũng học.',
        '勉強が好き。',
        '勉強中。 — Đang học.',
        'Mẹo: Gắng sức mà học',
        'Âm giống: ben kyô',
      ].join('\n'),
      tags: ['bài 1', 'N5'],
      image: 'data:image/png;base64,AAAA',
      createdAt: 10,
      updatedAt: 20,
    })
  })

  it('omits the reading when it equals the word, and every empty line', () => {
    const n = legacyToFlash({ id: 'n', deckId: 'd', word: 'ありがとう', reading: 'ありがとう', meaning: 'cảm ơn', hanviet: '', mnemonic: ' ', tags: [], examples: [], createdAt: 1, updatedAt: 1 })
    expect(n.back).toBe('cảm ơn')
    expect(n).not.toHaveProperty('image')
  })

  it('adds jlpt as a tag only once and drops pos, pitch, readingDotted, examples and the other old fields', () => {
    const n = legacyToFlash({ ...FULL, tags: ['N5', 'x'] })
    expect(n.tags).toEqual(['N5', 'x'])
    for (const k of ['pos', 'pitch', 'readingDotted', 'examples', 'word', 'reading', 'meaning', 'hanviet', 'jlpt', 'mnemonic', 'soundAlike']) {
      expect(n).not.toHaveProperty(k)
    }
  })

  it('a note missing word or meaning (or anything else) gives empty strings and does not throw', () => {
    expect(legacyToFlash({ id: 'n', deckId: 'd', reading: 'よみ', tags: [], examples: [], createdAt: 1, updatedAt: 1 })).toMatchObject({
      front: '',
      back: 'よみ',
    })
    const bare = legacyToFlash({ id: 'n' })
    expect(bare).toEqual({ id: 'n', deckId: '', front: '', back: '', tags: [], createdAt: 0, updatedAt: 0 })
    expect(() => legacyToFlash({ id: 'n', word: 5, examples: 'x', tags: [3, 't'], jlpt: 7 })).not.toThrow()
    expect(legacyToFlash({ id: 'n', word: 5, examples: [null, { jp: 1 }], tags: [3, 't'], jlpt: 7 })).toMatchObject({ front: '', back: '', tags: ['t'] })
  })
})

describe('pickKeptCard', () => {
  it('recognize with reps > 0 wins over a recall card with more reps', () => {
    expect(pickKeptCard([card('r', 'n', 'recall', 9), card('k', 'n', 'recognize', 2)]).id).toBe('k')
  })

  it('an unstudied recognize card loses to a studied recall card', () => {
    expect(pickKeptCard([card('k', 'n', 'recognize', 0), card('r', 'n', 'recall', 3)]).id).toBe('r')
  })

  it('all at reps 0: recognize', () => {
    expect(pickKeptCard([card('r', 'n', 'recall', 0), card('k', 'n', 'recognize', 0)]).id).toBe('k')
  })

  it('no recognize card: the highest reps', () => {
    expect(pickKeptCard([card('a', 'n', 'recall', 1), card('b', 'n', 'kanjiReadings', 4), card('c', 'n', 'listen', 2)]).id).toBe('b')
  })
})

describe('migrateLegacy', () => {
  it('keeps one card per note with its suspended and buriedUntil, without kind', () => {
    const { cards } = migrateLegacy(
      [{ ...FULL }],
      [
        card('k', 'n1', 'recognize', 2, { suspended: true, buriedUntil: 99, unlockedAt: 4 } as Partial<LegacyCard>),
        card('r', 'n1', 'recall', 5),
      ],
      [],
    )
    expect(cards).toEqual([{ id: 'k', noteId: 'n1', fsrs: fsrs(2), suspended: true, buriedUntil: 99 }])
  })

  it('re-points the logs of dropped cards to the kept card; orphan logs stay as they were', () => {
    const { logs } = migrateLegacy(
      [{ ...FULL }],
      [card('k', 'n1', 'recognize', 2), card('r', 'n1', 'recall', 5)],
      [log('l1', 'k'), log('l2', 'r'), log('l3', 'r'), log('l4', 'gone')],
    )
    expect(logs.map((l) => [l.id, l.cardId])).toEqual([
      ['l1', 'k'],
      ['l2', 'k'],
      ['l3', 'k'],
      ['l4', 'gone'],
    ])
  })

  it('drops a card whose note is missing and converts every note', () => {
    const { notes, cards } = migrateLegacy(
      [{ ...FULL }, { id: 'n2', deckId: 'd1', word: '水', reading: 'みず', meaning: 'nước', tags: [], examples: [], createdAt: 1, updatedAt: 1 }],
      [card('k', 'n1', 'recognize', 0), card('x', 'missing', 'recognize', 3), card('w', 'n2', 'recall', 0)],
      [],
    )
    expect(notes.map((n) => n.front)).toEqual(['勉強', '水'])
    expect(cards.map((c) => c.id)).toEqual(['k', 'w'])
  })

  it('turns a missing or malformed fsrs into a fresh New card and keeps the note', () => {
    for (const bad of [undefined, null, 'x', {}, { ...fsrs(3), due: 'soon' }, { ...fsrs(3), state: 9 }]) {
      const { notes, cards } = migrateLegacy(
        [{ ...FULL, createdAt: 77 }],
        [{ ...card('k', 'n1', 'recognize', 3), fsrs: bad } as unknown as LegacyCard],
        [],
      )
      expect(notes).toHaveLength(1)
      expect(cards).toHaveLength(1)
      expect(cards[0]).toMatchObject({ id: 'k', noteId: 'n1', fsrs: { state: 0, reps: 0, due: 77 } })
    }
  })

  it('gives a note without any card a fresh New card', () => {
    const { cards } = migrateLegacy([{ ...FULL, createdAt: 77 }], [], [])
    expect(cards).toHaveLength(1)
    expect(cards[0]).toMatchObject({ noteId: 'n1', suspended: false, fsrs: { state: 0, reps: 0, due: 77 } })
  })
})
