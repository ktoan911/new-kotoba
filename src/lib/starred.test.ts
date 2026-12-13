import { describe, expect, it } from 'vitest'
import type { Deck } from '../db/types'
import { starredOnlyDeckIds, starredOnlyEnd } from './starred'

const deck = (id: string, over: Partial<Deck> = {}): Deck => ({ id, name: id, archived: false, createdAt: 0, ...over })

describe('starredOnlyDeckIds', () => {
  it('holds the decks still in the mode, with their subdecks, and nothing of other decks', () => {
    const decks = [
      deck('n2', { starredOnlyUntil: 2_000 }),
      deck('n2-a', { parentId: 'n2' }),
      deck('n3'),
      deck('old', { starredOnlyUntil: 500 }),
    ]
    expect(starredOnlyDeckIds(decks, 1_000)).toEqual(new Set(['n2', 'n2-a']))
    expect(starredOnlyDeckIds(decks, 2_000)).toEqual(new Set())
  })
})

describe('starredOnlyEnd', () => {
  it('ends at the start of the study day after the last one', () => {
    // 2026-12-13 01:00 is still the study day of the 12th when days start at 04:00.
    const now = new Date(2026, 11, 13, 1, 0).getTime()
    expect(starredOnlyEnd(now, 1, 4)).toBe(new Date(2026, 11, 13, 4, 0).getTime())
    expect(starredOnlyEnd(now, 3, 4)).toBe(new Date(2026, 11, 15, 4, 0).getTime())
    expect(starredOnlyEnd(new Date(2026, 11, 13, 9, 0).getTime(), 1, 4)).toBe(new Date(2026, 11, 14, 4, 0).getTime())
  })
})
