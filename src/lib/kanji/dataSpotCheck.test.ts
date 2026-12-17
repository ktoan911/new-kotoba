/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { loadKanjiDict } from './dict'

// Exercise the same loader and relative path used for offline lookups, with the shipped JSON.
const dict = await loadKanjiDict(async (url) => {
  const path = new URL(String(url)).pathname
  return new Response(readFileSync(`${process.cwd()}/public${path}`, 'utf8'))
})
const entries = [...dict.values()]

describe('offline kanji data', () => {
  it('covers the full dictionary and preserves the five Mazii JLPT levels', () => {
    expect(dict.size).toBe(6359)
    expect(entries.filter((e) => e.source === 'mazii')).toHaveLength(2229)
    expect(entries.every((e) => /^\p{Unified_Ideograph}$/u.test(e.kanji))).toBe(true)
    expect(['5', '4', '3', '2', '1'].map((level) => entries.filter((e) => e.level === level).length))
      .toEqual([79, 167, 367, 373, 1243])
    expect(entries.every((e) => Number(e.stroke_count) > 0 && e.meaning.trim())).toBe(true)
  })

  it('fills the missing kanji without inventing JLPT levels, readings or examples', () => {
    const extra = entries.filter((e) => e.source === 'kanjidic2')
    expect(extra).toHaveLength(4130)
    expect(extra.every((e) => e.level === null && !e.examples.length && !e.composition.length && !e.top_comments.length)).toBe(true)
    expect(dict.get('嘘')).toMatchObject({ han_viet: 'HƯ', onyomi: 'キョ コ', kunyomi: 'うそ ふ.く', meaning: 'lie\nfalsehood' })
    expect(dict.get('𠮟')).toMatchObject({ han_viet: 'SẤT', stroke_count: '5', kunyomi: 'しか.る' })
    expect(dict.get('剝')?.han_viet).toBe('BÁC, PHỐC, BÓC')
    expect(dict.get('碵')).toMatchObject({ han_viet: '', onyomi: null, kunyomi: null, stroke_count: '14' })
    expect(dict.has('龘')).toBe(false)
  })

  it('keeps Vietnamese senses, multiple readings and components without a reading', () => {
    const learn = dict.get('学')!
    expect(learn).toMatchObject({ level: '5', stroke_count: '8', han_viet: 'HỌC', onyomi: 'ガク', kunyomi: 'まな.ぶ' })
    expect(learn.meaning).toContain('\n3. tri thức được hệ thống hóa')
    expect(learn.composition).toEqual([{ kanji: '子', han_viet: 'TỬ' }, { kanji: '龸', han_viet: null }])
    expect(dict.get('生')?.han_viet).toBe('SANH, SINH')
    expect(dict.get('込')).toMatchObject({ han_viet: '', onyomi: null })
    expect(dict.get('電')?.kunyomi).toBeNull()
  })

  it('keeps the different readings of the same example and the community feedback', () => {
    expect(entries.reduce((sum, e) => sum + e.examples.length, 0)).toBe(20638)
    expect(entries.reduce((sum, e) => sum + e.top_comments.length, 0)).toBe(10802)
    const day = dict.get('日')!
    const readings = day.examples.filter((e) => e.word === '一日').map((e) => e.reading)
    expect(readings).toEqual(['いちにち', 'いちじつ', 'ついたち'])
    expect(day.top_comments[0]).toMatchObject({
      username: expect.any(String), content: expect.stringContaining('Mặt trời'), like: 68, dislike: 6,
    })
  })
})
