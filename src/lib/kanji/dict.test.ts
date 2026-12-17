import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { KanjiEntry } from './dict'

// loadKanjiDict memoizes at module level: each test gets a fresh module.
let dict: typeof import('./dict')
beforeEach(async () => {
  vi.resetModules()
  dict = await import('./dict')
})

const GAKU: KanjiEntry = {
  source: 'mazii',
  kanji: '学',
  level: '5',
  stroke_count: '8',
  han_viet: 'HỌC',
  onyomi: 'ガク',
  kunyomi: 'まな.ぶ',
  meaning: '1. trường học\n2. học',
  composition: [{ kanji: '子', han_viet: 'TỬ' }, { kanji: '龸', han_viet: null }],
  examples: [{ word: '学生', reading: 'がくせい', han_viet: 'HỌC SANH', meaning: 'học sinh' }],
  top_comments: [{ username: 'An', content: 'Mẹo nhớ chữ 学', like: 10, dislike: 2 }],
}

const DATA: KanjiEntry[] = [
  GAKU,
  {
    source: 'mazii',
    kanji: '校',
    level: '5',
    stroke_count: '10',
    han_viet: 'GIÁO, HIỆU, HÀO',
    onyomi: 'コウ キョウ',
    kunyomi: null,
    meaning: 'trường học',
    composition: [],
    examples: [],
    top_comments: [],
  },
]

const EXTRA = {
  嘘: [['hư'], ['キョ', 'コ'], ['うそ', 'ふ.く'], ['lie', 'falsehood'], 14],
  学: [['học'], ['ガク'], ['まな.ぶ'], ['study'], 8],
}

function okFetch(body: unknown = DATA, extra: unknown = EXTRA) {
  return vi.fn<typeof fetch>(async (url) => {
    const payload = String(url).endsWith('kanjidic2_extra.json') ? extra : body
    return new Response(JSON.stringify(payload), { status: 200 })
  })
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
  it('keeps the entire Mazii entry when the supplement has the same kanji', async () => {
    const fetchFn = okFetch()
    const map = await dict.loadKanjiDict(fetchFn)
    expect(fetchFn).toHaveBeenCalledWith(new URL('kanji_dict/mazii_kanji.json', document.baseURI).href)
    expect(fetchFn).toHaveBeenCalledWith(new URL('kanji_dict/kanjidic2_extra.json', document.baseURI).href)
    expect(map.size).toBe(3)
    expect(map.get('学')).toEqual(GAKU)
    expect(map.get('校')?.kunyomi).toBeNull()
    expect(map.get('嘘')).toEqual({
      source: 'kanjidic2', kanji: '嘘', level: null, stroke_count: '14',
      han_viet: 'HƯ', onyomi: 'キョ コ', kunyomi: 'うそ ふ.く', meaning: 'lie\nfalsehood',
      composition: [], examples: [], top_comments: [],
    })
  })

  it('does not cache an empty or invalid dictionary', async () => {
    for (const body of [[], {}, [{}], [GAKU, GAKU], [{ ...GAKU, examples: null }]]) {
      await expect(dict.loadKanjiDict(okFetch(body))).rejects.toThrow('Dữ liệu Hán tự không hợp lệ')
    }
    await expect(dict.loadKanjiDict(okFetch(DATA, { 嘘: [] }))).rejects.toThrow('Dữ liệu Hán tự không hợp lệ')
    await expect(dict.loadKanjiDict(okFetch())).resolves.toHaveProperty('size', 3)
  })

  it('fetches each file once across concurrent and later calls', async () => {
    const fetchFn = okFetch()
    const [a, b] = await Promise.all([dict.loadKanjiDict(fetchFn), dict.loadKanjiDict(fetchFn)])
    const c = await dict.loadKanjiDict(fetchFn)
    expect(fetchFn).toHaveBeenCalledTimes(2)
    expect(a).toBe(b)
    expect(a).toBe(c)
  })

  it('rejects with an Error when the response is not ok, and a later call retries', async () => {
    const failing = vi.fn<typeof fetch>(async () => new Response('nope', { status: 404 }))
    await expect(dict.loadKanjiDict(failing)).rejects.toBeInstanceOf(Error)
    const fetchFn = okFetch()
    await expect(dict.loadKanjiDict(fetchFn)).resolves.toHaveProperty('size', 3)
    expect(fetchFn).toHaveBeenCalledTimes(2)
  })

  it('a network failure can be retried too', async () => {
    const failing = vi.fn<typeof fetch>(async () => {
      throw new TypeError('Failed to fetch')
    })
    await expect(dict.loadKanjiDict(failing)).rejects.toBeInstanceOf(Error)
    await expect(dict.loadKanjiDict(okFetch())).resolves.toHaveProperty('size', 3)
  })
})
