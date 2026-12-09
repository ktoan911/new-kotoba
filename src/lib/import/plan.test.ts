import { describe, expect, it } from 'vitest'
import type { Deck, Note } from '../../db/types'
import { dedupeKey, planImport, type ImportTarget, type OtherDeckPolicy, type SameDeckPolicy } from './plan'
import { recomputeStatus, type ImportItem } from './types'

const deck = (id: string, name: string, parentId?: string): Deck => {
  const d: Deck = { id, name, archived: false, createdAt: 0 }
  if (parentId !== undefined) d.parentId = parentId
  return d
}

const item = (index: number, word: string, reading: string, over: Partial<ImportItem> = {}): ImportItem =>
  recomputeStatus({
    index,
    source: word,
    kind: 'word',
    word,
    reading,
    meaning: `nghĩa ${word}`,
    tags: [],
    examples: [],
    status: 'ok',
    warnings: [],
    ...over,
  })

const note = (id: string, deckId: string, word: string, reading: string, over: Partial<Note> = {}): Note => ({
  id,
  deckId,
  word,
  reading,
  meaning: `nghĩa ${word}`,
  tags: [],
  examples: [],
  createdAt: 0,
  updatedAt: 0,
  ...over,
})

const DECKS = [deck('d1', 'Bài 1'), deck('d2', 'Bài 2')]
const TWO = [item(1, '勉強', 'べんきょう'), item(2, 'ありがとう', 'ありがとう')]

function plan(
  items: ImportItem[],
  over: {
    target?: ImportTarget
    decks?: Deck[]
    notes?: Note[]
    sameDeck?: SameDeckPolicy
    otherDeck?: OtherDeckPolicy
    readingsBlockNoteIds?: Set<string>
  } = {},
) {
  return planImport(items, {
    target: over.target ?? { deckId: 'd1' },
    decks: over.decks ?? DECKS,
    notes: over.notes ?? [],
    sameDeck: over.sameDeck ?? 'update',
    otherDeck: over.otherDeck ?? 'keep',
    ...(over.readingsBlockNoteIds ? { readingsBlockNoteIds: over.readingsBlockNoteIds } : {}),
  })
}

const block = (index: number, kanji: string, dotted: string) =>
  recomputeStatus({
    ...item(index, kanji, dotted.replace(/\./g, '')),
    kind: 'kanjiReadings',
    readingDotted: dotted,
    readings: dotted.split('、'),
    meaning: '',
  })

describe('dedupeKey', () => {
  it('keys words by word and reading, readings blocks by kanji', () => {
    expect(dedupeKey({ kind: 'word', word: '勉強', reading: 'べんきょう' })).toBe('w:勉強|べんきょう')
    expect(dedupeKey({ kind: 'kanjiReadings', word: '抱', reading: 'かかえる、だく' })).toBe('k:抱')
  })
})

describe('planImport', () => {
  it('creates new items in an empty target deck', () => {
    const p = plan(TWO)
    expect(p.create).toHaveLength(2)
    expect(p.create.map((w) => w.deckRef)).toEqual([{ deckId: 'd1' }, { deckId: 'd1' }])
    expect(p.update).toHaveLength(0)
    expect(p.skipped).toHaveLength(0)
    expect(p.newDecks).toEqual([])
    expect(p.otherDeckConflicts).toBe(0)
  })

  it('updates notes already in the target deck', () => {
    const notes = [note('n1', 'd1', '勉強', 'べんきょう'), note('n2', 'd1', 'ありがとう', 'ありがとう')]
    const p = plan(TWO, { notes })
    expect(p.create).toHaveLength(0)
    expect(p.update).toHaveLength(2)
    expect(p.update.map((w) => w.existingNoteId)).toEqual(['n1', 'n2'])
  })

  it("skips notes already in the target deck with sameDeck 'skip'", () => {
    const notes = [note('n1', 'd1', '勉強', 'べんきょう'), note('n2', 'd1', 'ありがとう', 'ありがとう')]
    const p = plan(TWO, { notes, sameDeck: 'skip' })
    expect(p.skipped).toHaveLength(2)
    expect(p.update).toHaveLength(0)
    expect(p.create).toHaveLength(0)
    expect(p.skipped[0]?.reason).toContain('Đã có')
  })

  describe('note already in another deck', () => {
    const notes = [note('n1', 'd2', '勉強', 'べんきょう')]
    const one = [item(1, '勉強', 'べんきょう')]

    it("'keep' skips it", () => {
      const p = plan(one, { notes, otherDeck: 'keep' })
      expect(p.skipped).toHaveLength(1)
      expect(p.skipped[0]?.reason).toContain('Bài 2')
      expect(p.create).toHaveLength(0)
      expect(p.otherDeckConflicts).toBe(1)
    })

    it("'move' moves it", () => {
      const p = plan(one, { notes, otherDeck: 'move' })
      expect(p.move).toHaveLength(1)
      expect(p.move[0]).toMatchObject({ existingNoteId: 'n1', deckRef: { deckId: 'd1' } })
      expect(p.otherDeckConflicts).toBe(1)
    })

    it("'copy' creates a separate note", () => {
      const p = plan(one, { notes, otherDeck: 'copy' })
      expect(p.create).toHaveLength(1)
      expect(p.create[0]?.existingNoteId).toBeUndefined()
      expect(p.otherDeckConflicts).toBe(1)
    })

    it('prefers the copy in the target deck when the word is in both', () => {
      const p = plan(one, { notes: [...notes, note('n9', 'd1', '勉強', 'べんきょう')], otherDeck: 'move' })
      expect(p.update.map((w) => w.existingNoteId)).toEqual(['n9'])
      expect(p.move).toHaveLength(0)
      expect(p.otherDeckConflicts).toBe(0)
    })
  })

  describe('readings blocks are the notes listed in readingsBlockNoteIds', () => {
    it('matches a block by its kanji even when it brings more readings', () => {
      const notes = [
        note('n1', 'd1', '抱', 'だく', { readingDotted: 'だ.く', meaning: 'Cách đọc: だ.く' }),
        note('n2', 'd1', '抱', 'ほう'),
      ]
      const p = plan([block(1, '抱', 'かか.える、だ.く')], { notes, readingsBlockNoteIds: new Set(['n1']) })
      expect(p.update).toHaveLength(1)
      expect(p.update[0]?.existingNoteId).toBe('n1')
      expect(p.create).toHaveLength(0)
    })

    it('matches a block whose meaning the user edited', () => {
      const notes = [note('n1', 'd1', '抱', 'だく', { readingDotted: 'だ.く', meaning: 'ôm, bế' })]
      const p = plan([block(1, '抱', 'かか.える、だ.く')], { notes, readingsBlockNoteIds: new Set(['n1']) })
      expect(p.update.map((w) => w.existingNoteId)).toEqual(['n1'])
      expect(p.create).toHaveLength(0)
    })

    it('a word note whose meaning looks like a block stays a word note', () => {
      const notes = [note('n1', 'd1', '読', 'よむ', { meaning: 'Cách đọc: よ.む' })]
      const again = plan([item(1, '読', 'よむ', { meaning: 'Cách đọc: よ.む' })], {
        notes,
        readingsBlockNoteIds: new Set(),
      })
      expect(dedupeKey(again.update[0]!.item)).toBe('w:読|よむ')
      expect(again.update.map((w) => w.existingNoteId)).toEqual(['n1'])
      expect(again.create).toHaveLength(0)
      // A free-text block for 読 is a new readings block, not an update of the word note.
      const fromBlock = plan([block(1, '読', 'よ.む')], { notes, readingsBlockNoteIds: new Set() })
      expect(fromBlock.create).toHaveLength(1)
      expect(fromBlock.update).toHaveLength(0)
    })
  })

  it('keeps the later of two identical items in one file', () => {
    const p = plan([item(1, '勉強', 'べんきょう'), item(2, '水', 'みず'), item(3, '勉強', 'べんきょう')])
    expect(p.create.map((w) => w.item.index)).toEqual([2, 3])
    expect(p.skipped).toHaveLength(1)
    expect(p.skipped[0]?.item.index).toBe(1)
    expect(p.skipped[0]?.reason).toBe('Trùng với dòng 3 trong file')
  })

  it('puts error items in errors and nowhere else', () => {
    const bad = item(1, '', '', { meaning: '' })
    const p = plan([bad, item(2, '水', 'みず')])
    expect(bad.status).toBe('error')
    expect(p.errors).toEqual([bad])
    expect(p.create.map((w) => w.item.index)).toEqual([2])
  })

  describe('decks', () => {
    it('sends an item with an unknown nested deck to a new deck once', () => {
      const p = plan([
        item(1, '勉強', 'べんきょう', { deck: 'N3 › Bài 5' }),
        item(2, '水', 'みず', { deck: 'N3 › Bài 5' }),
      ])
      expect(p.newDecks).toEqual([{ name: 'N3 › Bài 5' }])
      expect(p.create.map((w) => w.deckRef)).toEqual([{ newDeckName: 'N3 › Bài 5' }, { newDeckName: 'N3 › Bài 5' }])
    })

    it('hangs a new nested deck under its deepest existing ancestor', () => {
      const decks = [...DECKS, deck('n3', 'N3')]
      const p = plan([item(1, '勉強', 'べんきょう', { deck: 'N3 › Bài 5' })], { decks })
      expect(p.newDecks).toEqual([{ name: 'Bài 5', parentId: 'n3' }])
      expect(p.create[0]?.deckRef).toEqual({ newDeckName: 'Bài 5', parentId: 'n3' })
    })

    it('uses an existing deck found by path or by name', () => {
      const decks = [...DECKS, deck('n3', 'N3'), deck('b5', 'Bài 5', 'n3')]
      const p = plan(
        [item(1, '勉強', 'べんきょう', { deck: 'N3 › Bài 5' }), item(2, '水', 'みず', { deck: 'Bài 2' })],
        { decks },
      )
      expect(p.create.map((w) => w.deckRef)).toEqual([{ deckId: 'b5' }, { deckId: 'd2' }])
      expect(p.newDecks).toEqual([])
    })

    it('an item deck decides same-deck vs other-deck', () => {
      const notes = [note('n1', 'd2', '勉強', 'べんきょう')]
      const p = plan([item(1, '勉強', 'べんきょう', { deck: 'Bài 2' })], { notes })
      expect(p.update.map((w) => w.existingNoteId)).toEqual(['n1'])
    })

    it('a new target deck is listed and matches go to the other-deck policy', () => {
      const notes = [note('n1', 'd1', '勉強', 'べんきょう')]
      const p = plan(TWO, { target: { newDeck: { name: 'Bài đọc' } }, notes, otherDeck: 'move' })
      expect(p.newDecks).toEqual([{ name: 'Bài đọc' }])
      expect(p.move.map((w) => w.deckRef)).toEqual([{ newDeckName: 'Bài đọc' }])
      expect(p.create.map((w) => w.deckRef)).toEqual([{ newDeckName: 'Bài đọc' }])
    })

    it('a new target deck that already exists under the same parent is reused', () => {
      const decks = [...DECKS, deck('c1', 'Con', 'd1')]
      const p = plan(TWO, { target: { newDeck: { name: 'Con', parentId: 'd1' } }, decks })
      expect(p.newDecks).toEqual([])
      expect(p.create.map((w) => w.deckRef)).toEqual([{ deckId: 'c1' }, { deckId: 'c1' }])
    })
  })

  it('plans 10,000 items against 10,000 notes in under a second', () => {
    const notes = Array.from({ length: 10_000 }, (_, i) =>
      note(`n${i}`, i % 2 === 0 ? 'd1' : 'd2', `語${i}`, `ご${i}`),
    )
    const items = Array.from({ length: 10_000 }, (_, i) =>
      item(i + 1, `語${i + 5_000}`, `ご${i + 5_000}`, { deck: i % 3 === 0 ? 'N3 › Bài 5' : undefined }),
    )
    const start = performance.now()
    const p = plan(items, { notes, otherDeck: 'move' })
    const ms = performance.now() - start
    expect(p.create.length + p.update.length + p.move.length).toBe(10_000)
    expect(ms).toBeLessThan(1000)
  })
})
