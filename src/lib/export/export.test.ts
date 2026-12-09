import { describe, expect, it } from 'vitest'
import type { Deck, Note } from '../../db/types'
import { normalizeJson } from '../import/normalizeJson'
import { parseFreeText } from '../import/parseFreeText'
import { planImport, type PlanContext } from '../import/plan'
import type { ImportItem } from '../import/types'
import { exportDeckJson } from './deckJson'
import { exportFreeText } from './freeText'

const note = (id: string, fields: Partial<Note> & Pick<Note, 'word' | 'reading' | 'meaning'>): Note => ({
  id,
  deckId: 'bai5',
  tags: [],
  examples: [],
  createdAt: 0,
  updatedAt: 0,
  ...fields,
})

const NOTES: Note[] = [
  note('benkyou', {
    word: '勉強',
    reading: 'べんきょう',
    meaning: 'học tập, sự học',
    hanviet: 'MIỄN CƯỜNG',
    pos: 'danh từ, động từ する',
    jlpt: 'N5',
    tags: ['bài 1', 'N5'],
    examples: [
      { jp: '毎日日本語を勉強します。', reading: 'まいにちにほんごをべんきょうします。', vi: 'Mỗi ngày tôi học tiếng Nhật.' },
      { jp: '勉強が好きです。' },
    ],
    mnemonic: 'Gắng (miễn) sức (cường) thì mới học được',
  }),
  note('arigatou', { word: 'ありがとう', reading: 'ありがとう', meaning: 'cảm ơn' }),
  note('taberu', { word: '食べる', reading: 'たべる', readingDotted: 'た.べる', meaning: 'ăn' }),
  note('somatsu', {
    word: '粗末',
    reading: 'そまつ',
    meaning: 'Sự hèn mọn; thô sơ, sơ sài (đồ ăn)',
    hanviet: 'THÔ MẠT',
  }),
  note('daku', {
    word: '抱',
    reading: 'かかえる、だく',
    readingDotted: 'かか.える、だ.く',
    meaning: 'Cách đọc: かか.える、だ.く',
  }),
  note('yobou', { word: '予防', reading: 'よぼう', meaning: 'Phòng ngừa, đề phòng', hanviet: 'DƯ PHÒNG' }),
]
const BLOCKS = new Set(['daku'])

const DECK: Deck = { id: 'bai5', name: 'Bài 5', archived: false, createdAt: 0 }
const EMPTY_DECK: Deck = { id: 'trong', name: 'Trống', archived: false, createdAt: 0 }

/** Plans `items` into `deck`, which already holds `notes` (blocks listed in `blocks`). */
function plan(items: ImportItem[], deck: Deck, notes: Note[] = [], blocks = new Set<string>()) {
  const ctx: PlanContext = {
    target: { deckId: deck.id },
    decks: [deck],
    notes,
    sameDeck: 'update',
    otherDeck: 'keep',
    readingsBlockNoteIds: blocks,
  }
  return planImport(items, ctx)
}

const byWord = (items: ImportItem[], w: string) => items.find((x) => x.word === w)!

/** The block note as already stored in the target deck, with an edited meaning: matching uses the kanji only. */
const storedBlock = note('stored-daku', {
  word: '抱',
  reading: 'だく',
  meaning: 'ôm (ghi chú riêng)',
  deckId: DECK.id,
})

describe('exportDeckJson', () => {
  it('writes {deck, words} with only the fields that have a value', () => {
    const data = JSON.parse(exportDeckJson('N3 › Bài 5', NOTES, BLOCKS))
    expect(data.deck).toBe('N3 › Bài 5')
    expect(data.words).toHaveLength(NOTES.length)
    expect(data.words[1]).toEqual({ word: 'ありがとう', reading: 'ありがとう', meaning: 'cảm ơn' })
    expect(data.words[2]).toEqual({ word: '食べる', reading: 'た.べる', meaning: 'ăn' })
    expect(data.words[4]).toEqual({ kind: 'kanjiReadings', word: '抱', readings: ['かか.える', 'だ.く'] })
  })

  it('round-trips through normalizeJson and planImport into an empty deck', () => {
    const parsed = normalizeJson(exportDeckJson('N3 › Bài 5', NOTES, BLOCKS))
    expect(parsed.fatal).toBeUndefined()
    expect(parsed.fileDeck).toBe('N3 › Bài 5')
    const p = plan(parsed.items, EMPTY_DECK)
    expect(p.errors).toEqual([])
    expect(p.create).toHaveLength(NOTES.length)
    const created = p.create.map((w) => w.item)
    for (const n of NOTES.filter((x) => !BLOCKS.has(x.id))) {
      const item = byWord(created, n.word)
      expect(item.kind).toBe('word')
      expect({
        word: item.word,
        reading: item.reading,
        readingDotted: item.readingDotted,
        meaning: item.meaning,
        hanviet: item.hanviet,
        pos: item.pos,
        jlpt: item.jlpt,
        tags: item.tags,
        examples: item.examples,
        mnemonic: item.mnemonic,
      }).toEqual({
        word: n.word,
        reading: n.reading,
        readingDotted: n.readingDotted,
        meaning: n.meaning,
        hanviet: n.hanviet,
        pos: n.pos,
        jlpt: n.jlpt,
        tags: n.tags,
        examples: n.examples,
        mnemonic: n.mnemonic,
      })
    }
    const block = byWord(created, '抱')
    expect(block).toMatchObject({
      kind: 'kanjiReadings',
      reading: 'かかえる、だく',
      readingDotted: 'かか.える、だ.く',
      readings: ['かか.える', 'だ.く'],
    })
  })

  it('re-imports the 抱 block as an update of the block already in the deck', () => {
    const parsed = normalizeJson(exportDeckJson('Bài 5', NOTES, BLOCKS))
    const p = plan(parsed.items, DECK, [storedBlock], new Set([storedBlock.id]))
    expect(p.update.map((w) => [w.item.word, w.item.kind, w.existingNoteId])).toEqual([
      ['抱', 'kanjiReadings', storedBlock.id],
    ])
    expect(p.create.map((w) => w.item.word)).not.toContain('抱')
  })
})

describe('exportFreeText', () => {
  it('writes one line per word and the block as its kanji then one reading per line', () => {
    expect(exportFreeText(NOTES, BLOCKS).split('\n')).toEqual([
      '勉強,べんきょう học tập, sự học MIỄN CƯỜNG',
      'ありがとう,cảm ơn',
      '食べる,た.べる ăn',
      '粗末,そまつ Sự hèn mọn; thô sơ, sơ sài (đồ ăn) THÔ MẠT',
      '抱',
      'かか.える',
      'だ.く',
      '予防,よぼう Phòng ngừa, đề phòng DƯ PHÒNG',
      '',
    ])
  })

  it('round-trips through parseFreeText, the 抱 block included', () => {
    const { items } = parseFreeText(exportFreeText(NOTES, BLOCKS))
    expect(items.every((x) => x.status === 'ok')).toBe(true)
    expect(items).toHaveLength(NOTES.length)
    for (const n of NOTES.filter((x) => !BLOCKS.has(x.id))) {
      const item = byWord(items, n.word)
      expect(item.kind).toBe('word')
      expect([item.word, item.reading, item.readingDotted, item.meaning, item.hanviet]).toEqual([
        n.word,
        n.reading,
        n.readingDotted,
        n.meaning,
        n.hanviet,
      ])
    }
    expect(byWord(items, '抱')).toMatchObject({
      kind: 'kanjiReadings',
      reading: 'かかえる、だく',
      readingDotted: 'かか.える、だ.く',
      readings: ['かか.える', 'だ.く'],
    })
  })

  it('re-imports the 抱 block as an update of the block already in the deck', () => {
    const { items } = parseFreeText(exportFreeText(NOTES, BLOCKS))
    const p = plan(items, DECK, [storedBlock], new Set([storedBlock.id]))
    expect(p.update.map((w) => [w.item.word, w.item.kind, w.existingNoteId])).toEqual([
      ['抱', 'kanjiReadings', storedBlock.id],
    ])
    expect(p.create).toHaveLength(NOTES.length - 1)
  })
})
