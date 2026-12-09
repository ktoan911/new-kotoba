import { describe, expect, it } from 'vitest'
import type { Deck } from '../db/types'
import { ancestorIds, deckPath, findDeckByPath, subtreeIds } from './decks'

const deck = (id: string, name: string, parentId?: string, extra: Partial<Deck> = {}): Deck => ({
  id,
  name,
  parentId,
  archived: false,
  createdAt: 0,
  ...extra,
})

const n3 = deck('n3', 'N3')
const bai5 = deck('bai5', 'Bài 5', 'n3')
const bai6 = deck('bai6', 'Bài 6', 'n3')
const decks = [n3, bai5, bai6]

describe('deck tree helpers', () => {
  it('subtreeIds includes the deck itself and all descendants', () => {
    expect(subtreeIds(decks, ['n3'])).toEqual(new Set(['n3', 'bai5', 'bai6']))
    expect(subtreeIds(decks, ['bai5'])).toEqual(new Set(['bai5']))
  })

  it('subtreeIds recurses through several levels', () => {
    const tree = [...decks, deck('bai5a', 'Phần A', 'bai5')]
    expect(subtreeIds(tree, ['n3'])).toEqual(new Set(['n3', 'bai5', 'bai6', 'bai5a']))
  })

  it('subtreeIds drops archived decks and their descendants', () => {
    const tree = [n3, deck('bai5', 'Bài 5', 'n3', { archived: true }), bai6, deck('bai5a', 'Phần A', 'bai5')]
    expect(subtreeIds(tree, ['n3'])).toEqual(new Set(['n3', 'bai6']))
    expect(subtreeIds(tree, ['bai5'])).toEqual(new Set())
  })

  it('subtreeIds skips a root that sits under an archived deck', () => {
    const tree = [n3, deck('bai5', 'Bài 5', 'n3', { archived: true }), bai6, deck('bai5a', 'Phần A', 'bai5')]
    expect(subtreeIds(tree, ['bai5a'])).toEqual(new Set())
    expect(subtreeIds(tree, ['bai5a', 'bai6'])).toEqual(new Set(['bai6']))
  })

  it('subtreeIds with includeArchived keeps archived decks and everything under them', () => {
    const tree = [n3, deck('bai5', 'Bài 5', 'n3', { archived: true }), bai6, deck('bai5a', 'Phần A', 'bai5')]
    expect(subtreeIds(tree, ['n3'], { includeArchived: true })).toEqual(new Set(['n3', 'bai5', 'bai6', 'bai5a']))
    expect(subtreeIds(tree, ['bai5a'], { includeArchived: true })).toEqual(new Set(['bai5a']))
  })

  it('ancestorIds goes from parent up to the root', () => {
    const tree = [...decks, deck('bai5a', 'Phần A', 'bai5')]
    expect(ancestorIds(tree, 'bai5a')).toEqual(['bai5', 'n3'])
    expect(ancestorIds(tree, 'n3')).toEqual([])
  })

  it('deckPath joins names from the root', () => {
    expect(deckPath(decks, 'bai5')).toBe('N3 › Bài 5')
    expect(deckPath(decks, 'n3')).toBe('N3')
  })

  it('findDeckByPath matches a full path or a single name', () => {
    expect(findDeckByPath(decks, 'N3 › Bài 5')).toBe(bai5)
    expect(findDeckByPath(decks, ' N3›Bài 6 ')).toBe(bai6)
    expect(findDeckByPath(decks, 'N3')).toBe(n3)
    expect(findDeckByPath(decks, 'Bài 6')).toBe(bai6)
    expect(findDeckByPath(decks, 'N2 › Bài 5')).toBeUndefined()
  })
})
