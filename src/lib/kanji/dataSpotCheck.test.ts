/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// The committed data file (scripts/build-kanji.mjs), read from disk as the app would fetch it.
const data = JSON.parse(readFileSync(`${process.cwd()}/public/data/kanji.json`, 'utf8')) as Record<
  string,
  [hanViet: string[], on: string[], kun: string[], meanings: string[], strokes: number]
>

/** Spec §5.5: the first Hán Việt reading of common kanji. */
const FIRST_READING: [char: string, hanViet: string][] = [
  ['学', 'học'], ['生', 'sinh'], ['本', 'bản'], ['読', 'độc'], ['日', 'nhật'], ['人', 'nhân'], ['大', 'đại'],
  ['年', 'niên'], ['国', 'quốc'], ['食', 'thực'], ['北', 'bắc'], ['何', 'hà'], ['春', 'xuân'], ['肉', 'nhục'],
  ['電', 'điện'], ['行', 'hành'], ['水', 'thủy'], ['火', 'hỏa'], ['山', 'sơn'], ['川', 'xuyên'], ['月', 'nguyệt'],
  ['木', 'mộc'], ['金', 'kim'], ['土', 'thổ'], ['先', 'tiên'], ['語', 'ngữ'], ['話', 'thoại'], ['書', 'thư'],
  ['見', 'kiến'], ['会', 'hội'],
  // A kokuji KANJIDIC2 reads "đèn"; the override sets it right.
  ['畑', 'điền'],
]

/** Old and new tone placement compare equal: thuỷ = thủy, hoả = hỏa, hoà = hòa. */
function normalizeTone(reading: string): string {
  // Decompose, then move the tone mark (grave, acute, tilde, hook, dot below) to the end, so its vowel does not matter.
  const decomposed = reading.normalize('NFD')
  const tones = decomposed.match(/[̣̀́̃̉]/gu) ?? []
  return decomposed.replace(/[̣̀́̃̉]/gu, '') + tones.join('')
}

describe('public/data/kanji.json', () => {
  it.each(FIRST_READING)('%s reads %s first', (char, hanViet) => {
    const entry = data[char]
    expect(entry, char).toBeDefined()
    expect(normalizeTone(entry[0][0] ?? '')).toBe(normalizeTone(hanViet))
  })

  it('holds every JIS X 0208 kanji, including 嘘 and 噂', () => {
    expect(Object.keys(data).length).toBeGreaterThanOrEqual(6000)
    expect(data['嘘']).toBeDefined()
    expect(data['噂']).toBeDefined()
  })

  it('has the jōyō kanji outside JIS X 0208, with readings from the overrides', () => {
    expect(data['𠮟'][0]).toEqual(['sất'])
    expect(data['剝'][0][0]).toBe('bác')
  })

  it('normalizeTone treats old and new tone placement as equal', () => {
    expect(normalizeTone('thuỷ')).toBe(normalizeTone('thủy'))
    expect(normalizeTone('hoả')).toBe(normalizeTone('hỏa'))
    expect(normalizeTone('học')).not.toBe(normalizeTone('hóc'))
  })
})
