import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { KanjiEntry } from './dict'

// loadKanjiDict memoizes at module level: each test gets a fresh module.
let dict: typeof import('./dict')
beforeEach(async () => {
  vi.resetModules()
  dict = await import('./dict')
})

const DATA = {
  学: [['học'], ['ガク'], ['まな.ぶ'], ['study', 'learning', 'science'], 8],
  生: [['sinh', 'sanh'], ['セイ', 'ショウ'], ['い.きる'], ['life'], 5],
}

const GAKU: KanjiEntry = {
  char: '学',
  hanViet: ['học'],
  on: ['ガク'],
  kun: ['まな.ぶ'],
  meanings: ['study', 'learning', 'science'],
  strokes: 8,
}

function okFetch(body: unknown = DATA) {
  return vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status: 200 }))
}

describe('kanjiIn', () => {
  it('lists distinct kanji in order of appearance, ignoring kana and Latin', () => {
    expect(dict.kanjiIn('日本語のテスト漢字日')).toEqual(['日', '本', '語', '漢', '字'])
    expect(dict.kanjiIn('abc ひらがな カタカナ ＡＢＣ 123 ！')).toEqual([])
  })

  it('keeps kanji outside the BMP and skips the repeat mark 々', () => {
    expect(dict.kanjiIn('𠮟る 人々')).toEqual(['𠮟', '人'])
  })
})

describe('lookupKanji', () => {
  const map = new Map([['学', GAKU]])

  it('pairs each kanji with its entry, undefined when unknown', () => {
    expect(dict.lookupKanji('学校', map)).toEqual([
      { char: '学', entry: GAKU },
      { char: '校', entry: undefined },
    ])
  })

  it('caps the list at max (12 by default)', () => {
    const text = '一二三四五六七八九十百千万円'
    expect(dict.lookupKanji(text, map)).toHaveLength(12)
    expect(dict.lookupKanji(text, map, 3).map((r) => r.char)).toEqual(['一', '二', '三'])
  })
})

describe('loadKanjiDict', () => {
  it('fetches data/kanji.json relative to the document and builds entries', async () => {
    const fetchFn = okFetch()
    const map = await dict.loadKanjiDict(fetchFn)
    expect(fetchFn).toHaveBeenCalledWith(new URL('data/kanji.json', document.baseURI).href)
    expect(map.get('学')).toEqual(GAKU)
    expect(map.get('生')?.hanViet).toEqual(['sinh', 'sanh'])
    expect(map.size).toBe(2)
  })

  it('fetches once across concurrent and later calls', async () => {
    const fetchFn = okFetch()
    const [a, b] = await Promise.all([dict.loadKanjiDict(fetchFn), dict.loadKanjiDict(fetchFn)])
    const c = await dict.loadKanjiDict(fetchFn)
    expect(fetchFn).toHaveBeenCalledTimes(1)
    expect(a).toBe(b)
    expect(a).toBe(c)
  })

  it('rejects with an Error when the response is not ok, and a later call retries', async () => {
    const failing = vi.fn<typeof fetch>(async () => new Response('nope', { status: 404 }))
    await expect(dict.loadKanjiDict(failing)).rejects.toBeInstanceOf(Error)
    const fetchFn = okFetch()
    await expect(dict.loadKanjiDict(fetchFn)).resolves.toHaveProperty('size', 2)
    expect(fetchFn).toHaveBeenCalledTimes(1)
  })

  it('a network failure can be retried too', async () => {
    const failing = vi.fn<typeof fetch>(async () => {
      throw new TypeError('Failed to fetch')
    })
    await expect(dict.loadKanjiDict(failing)).rejects.toBeInstanceOf(Error)
    await expect(dict.loadKanjiDict(okFetch())).resolves.toHaveProperty('size', 2)
  })
})
