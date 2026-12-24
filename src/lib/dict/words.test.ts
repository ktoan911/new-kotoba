import { describe, expect, it } from 'vitest'
import type { KanjiEntry } from '../kanji/dict'
import { buildWordIndex, foldVi, searchWords, wordBack } from './words'

const kanji = (k: string, examples: KanjiEntry['examples']): KanjiEntry => ({
  source: 'mazii',
  kanji: k,
  level: '5',
  stroke_count: '4',
  han_viet: '',
  onyomi: null,
  kunyomi: null,
  meaning: '',
  composition: [],
  examples,
  top_comments: [],
})

const dict = new Map([
  [
    '日',
    kanji('日', [
      { word: '日', reading: 'ひ', han_viet: 'NHẬT', meaning: 'mặt trời' },
      { word: '一日', reading: 'ついたち', han_viet: 'NHẤT NHẬT', meaning: 'ngày mồng 1' },
      { word: '毎日', reading: 'まいにち', han_viet: 'MỖI NHẬT', meaning: 'hàng ngày .' },
    ]),
  ],
  [
    '毎',
    kanji('毎', [
      { word: '毎日', reading: 'まいにち', han_viet: 'MỖI NHẬT', meaning: 'mỗi ngày' },
      { word: '毎朝', reading: 'まいあさ', han_viet: 'MỖI TRIÊU', meaning: 'mỗi sáng' },
    ]),
  ],
  ['学', kanji('学', [{ word: '学生', reading: 'がくせい', han_viet: 'HỌC SINH', meaning: 'học sinh' }])],
])

describe('Tra từ offline', () => {
  const index = buildWordIndex(dict)

  it('merges a word listed under several kanji', () => {
    const e = index.entries.find((x) => x.word === '毎日')!
    expect(e.meanings).toEqual(['hàng ngày', 'mỗi ngày'])
    expect(index.entries).toHaveLength(5)
  })

  it('finds by word and by reading, in any kana', () => {
    expect(searchWords(index, '毎日').map((e) => e.word)).toEqual(['毎日'])
    expect(searchWords(index, 'マイニチ').map((e) => e.word)).toEqual(['毎日'])
    expect(searchWords(index, '毎').map((e) => e.word).sort()).toEqual(['毎日', '毎朝'].sort())
    expect(searchWords(index, '日').map((e) => e.word)).toEqual(['日', '一日', '毎日'])
  })

  it('finds by Vietnamese meaning, marks optional', () => {
    expect(searchWords(index, 'mỗi ngày').map((e) => e.word)).toEqual(['毎日'])
    expect(searchWords(index, 'hoc sinh').map((e) => e.word)).toEqual(['学生'])
    expect(searchWords(index, 'ngày').map((e) => e.word).sort()).toEqual(['一日', '毎日'].sort())
    expect(searchWords(index, 'mặt trời')[0].word).toBe('日')
    expect(searchWords(index, 'hộc')).toEqual([])
    expect(foldVi('Đường')).toBe('duong')
  })

  it('writes a card back', () => {
    expect(wordBack({ word: '学生', reading: 'がくせい', meanings: ['học sinh'] })).toBe('がくせい · học sinh')
    expect(wordBack({ word: 'すし', reading: 'すし', meanings: ['sushi'] })).toBe('sushi')
  })
})
