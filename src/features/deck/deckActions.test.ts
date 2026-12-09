import { describe, expect, it } from 'vitest'
import type { Deck } from '../../db/types'
import { deckOptions, deckTreeIds, fileSlug } from './deckActions'

const deck = (id: string, name: string, parentId?: string, archived = false): Deck => ({
  id,
  name,
  parentId,
  archived,
  createdAt: 0,
})

describe('fileSlug', () => {
  it('turns a deck path into a file name, keeping Vietnamese letters', () => {
    expect(fileSlug('N3 › Bài 5')).toBe('N3-Bài-5')
    expect(fileSlug('Từ: vựng / "khó"?')).toBe('Từ-vựng-khó')
  })

  it('falls back to "tap" when nothing usable is left', () => {
    expect(fileSlug(' ›/ ')).toBe('tap')
  })
})

describe('deckTreeIds', () => {
  const decks = [deck('a', 'N3'), deck('a1', 'Bài 5', 'a'), deck('a2', 'Cũ', 'a', true), deck('z', 'Lưu', undefined, true), deck('z1', 'Con', 'z')]

  it('is the subtree Học studies: archived subdecks are left out', () => {
    expect(deckTreeIds(decks, 'a')).toEqual(new Set(['a', 'a1']))
  })

  it('an archived deck keeps its whole subtree', () => {
    expect(deckTreeIds(decks, 'z')).toEqual(new Set(['z', 'z1']))
    expect(deckTreeIds(decks, 'z1')).toEqual(new Set(['z1']))
  })

  it('an unknown deck has no words', () => {
    expect(deckTreeIds(decks, 'x').size).toBe(0)
  })
})

describe('deckOptions', () => {
  it('lists every deck by its path, numbers in natural order', () => {
    const decks = [deck('x', 'Bài 10'), deck('y', 'Bài 2'), deck('y1', 'Ôn', 'y')]
    expect(deckOptions(decks)).toEqual([
      { id: 'y', path: 'Bài 2' },
      { id: 'y1', path: 'Bài 2 › Ôn' },
      { id: 'x', path: 'Bài 10' },
    ])
  })
})
