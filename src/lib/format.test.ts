import { describe, expect, it } from 'vitest'
import { formatDuration, formatPercent, normalizeVietnamese } from './format'

describe('formatDuration', () => {
  it('shows whole minutes, then hours and minutes', () => {
    expect(formatDuration(0)).toBe('0 phút')
    expect(formatDuration(59_000)).toBe('dưới 1 phút')
    expect(formatDuration(12 * 60_000 + 30_000)).toBe('12 phút')
    expect(formatDuration(60 * 60_000)).toBe('1 giờ')
    expect(formatDuration(65 * 60_000)).toBe('1 giờ 5 phút')
  })
})

describe('formatPercent', () => {
  it('rounds to a whole percent', () => {
    expect(formatPercent(0.9)).toBe('90%')
    expect(formatPercent(0.876)).toBe('88%')
    expect(formatPercent(1)).toBe('100%')
  })
})

describe('normalizeVietnamese', () => {
  it('drops accents, đ, case, extra spaces and edge punctuation', () => {
    expect(normalizeVietnamese('  Đồ  Ăn! ')).toBe('do an')
  })
})
