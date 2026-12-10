import { describe, expect, it } from 'vitest'
import { shuffle } from './shuffle'

/** A small deterministic generator (mulberry32). */
function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

describe('shuffle', () => {
  const xs = Array.from({ length: 20 }, (_, i) => i)

  it('is deterministic for a seeded rng and keeps every item', () => {
    const a = shuffle(xs, seeded(7))
    expect(a).toEqual(shuffle(xs, seeded(7)))
    expect([...a].sort((x, y) => x - y)).toEqual(xs)
    expect(a).not.toEqual(xs)
  })

  it('does not change its input', () => {
    const copy = [...xs]
    shuffle(xs, seeded(1))
    expect(xs).toEqual(copy)
  })

  it('handles empty and single lists', () => {
    expect(shuffle([])).toEqual([])
    expect(shuffle([1])).toEqual([1])
  })
})
