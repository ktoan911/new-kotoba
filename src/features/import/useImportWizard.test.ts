import { describe, expect, it } from 'vitest'
import { normalizeJson } from '../../lib/import/normalizeJson'
import { parseFreeText } from '../../lib/import/parseFreeText'
import type { ImportItem } from '../../lib/import/types'
import { editItem } from './useImportWizard'

const word = (json: Record<string, unknown>): ImportItem => normalizeJson(JSON.stringify([json])).items[0]
const block = (): ImportItem => parseFreeText('かか.える\nだ.く\n( 3 cách đọc )').items[0]

describe('editItem', () => {
  it('a word reading goes through the import reading rules', () => {
    const it0 = word({ word: '抱える', meaning: 'ôm' })
    expect(it0.warnings.map((w) => w.code)).toEqual(['missing-reading'])

    const romaji = editItem(it0, 'reading', ' kakaeru ')
    expect(romaji).toMatchObject({ reading: 'かかえる', status: 'ok' })

    const dotted = editItem(romaji, 'reading', 'かか.える')
    expect(dotted).toMatchObject({ reading: 'かかえる', readingDotted: 'かか.える' })

    const plain = editItem(dotted, 'reading', 'かかえる')
    expect(plain.reading).toBe('かかえる')
    expect('readingDotted' in plain).toBe(false)
  })

  it('a kana-only word with no reading reads as itself', () => {
    const it0 = word({ word: '', meaning: 'cảm ơn' })
    expect(it0.status).toBe('error')
    expect(editItem(it0, 'word', 'ありがとう')).toMatchObject({ word: 'ありがとう', reading: 'ありがとう', status: 'ok' })
  })

  it('a cleared optional cell is removed, never stored as an empty string', () => {
    const it0 = word({ word: '勉強', reading: 'べんきょう', meaning: 'học', hanviet: 'MIỄN CƯỜNG', pos: 'danh từ', jlpt: 5 })
    for (const field of ['hanviet', 'pos', 'jlpt'] as const) {
      const cleared = editItem(it0, field, '  ')
      expect(field in cleared).toBe(false)
    }
    expect(editItem(it0, 'tags', ' ').tags).toEqual([])
  })

  it('tags split on commas, semicolons and 、, without duplicates', () => {
    const it0 = word({ word: '水', meaning: 'nước' })
    expect(editItem(it0, 'tags', 'bài 1, N5；bài 1、 nước').tags).toEqual(['bài 1', 'N5', 'nước'])
  })

  it('an invalid JLPT value is ignored, a valid one is stored', () => {
    const it0 = word({ word: '水', meaning: 'nước' })
    expect(editItem(it0, 'jlpt', 'N3').jlpt).toBe('N3')
    expect('jlpt' in editItem(it0, 'jlpt', 'N9')).toBe(false)
  })

  it('clearing the meaning makes the row an error again', () => {
    const it0 = word({ word: '水', meaning: 'nước' })
    expect(editItem(it0, 'meaning', '').status).toBe('error')
  })

  it('a readings block reading edit rewrites readings, reading and readingDotted', () => {
    const it0 = editItem(block(), 'word', '抱')
    expect(it0.warnings.map((w) => w.code)).toEqual(['block-missing-readings'])

    const three = editItem(it0, 'reading', 'かか.える、だ.く, ホウ')
    expect(three).toMatchObject({
      readings: ['かか.える', 'だ.く', 'ホウ'],
      reading: 'かかえる、だく、ホウ',
      readingDotted: 'かか.える、だ.く、ホウ',
      status: 'ok',
    })

    const undottedOnly = editItem(three, 'reading', 'ホウ')
    expect(undottedOnly).toMatchObject({ readings: ['ホウ'], reading: 'ホウ' })
    expect('readingDotted' in undottedOnly).toBe(false)
    expect(undottedOnly.warnings.map((w) => w.code)).toEqual(['block-missing-readings'])
  })

  it('returns the same item when nothing changed', () => {
    const it0 = word({ word: '水', reading: 'みず', meaning: 'nước' })
    expect(editItem(it0, 'meaning', 'nước')).toBe(it0)
  })
})
