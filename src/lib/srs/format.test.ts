import { describe, expect, it } from 'vitest'
import { formatInterval } from './format'

describe('formatInterval', () => {
  it.each([
    [30_000, '< 1 ph'],
    [60_000, '1 ph'],
    [600_000, '10 ph'],
    [3 * 3600_000, '3 giờ'],
    [3 * 86400_000, '3 ngày'],
    [36 * 86400_000, '1,2 tháng'],
    [548 * 86400_000, '1,5 năm'],
    [60 * 86400_000, '2 tháng'],
  ])('%i ms -> %s', (ms, label) => {
    expect(formatInterval(ms)).toBe(label)
  })
})
