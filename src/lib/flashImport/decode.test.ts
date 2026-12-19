import { describe, expect, it } from 'vitest'
import { decodeText } from './decode'

const utf8 = (s: string) => new TextEncoder().encode(s)

describe('decodeText', () => {
  it('reads UTF-8, with or without a BOM', () => {
    expect(decodeText(utf8('駅\tnhà ga'))).toBe('駅\tnhà ga')
    expect(decodeText(new Uint8Array([0xef, 0xbb, 0xbf, ...utf8('駅')]))).toBe('駅')
  })
  it('reads a Shift_JIS file (Excel on a Japanese Windows)', () => {
    // 駅 TAB えき in Shift_JIS
    expect(decodeText(new Uint8Array([0x89, 0x77, 0x09, 0x82, 0xa6, 0x82, 0xab]))).toBe('駅\tえき')
  })
  it('reads UTF-16 by its BOM', () => {
    expect(decodeText(new Uint8Array([0xff, 0xfe, 0xc5, 0x99]))).toBe('駅')
  })
})
