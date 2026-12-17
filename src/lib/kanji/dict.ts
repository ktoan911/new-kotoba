/** Common shape for both sources. Only Mazii supplies JLPT levels and the extra detail sections. */
export interface KanjiEntry {
  source: 'mazii' | 'kanjidic2'
  kanji: string
  level: string | null
  stroke_count: string
  han_viet: string
  onyomi: string | null
  kunyomi: string | null
  meaning: string
  composition: { kanji: string; han_viet: string | null }[]
  examples: { word: string; reading: string; han_viet: string; meaning: string }[]
  top_comments: { username: string; content: string; like: number; dislike: number }[]
}

type ExtraEntry = [hanViet: string[], on: string[], kun: string[], meanings: string[], strokes: number]

/** CJK unified ideographs in every block (incl. outside the BMP, e.g. 𠮟); not 々 or 〆. */
const IDEOGRAPH = /\p{Unified_Ideograph}/u

/** Distinct kanji of `text`, in order of first appearance. */
export function kanjiIn(text: string): string[] {
  const seen = new Set<string>()
  for (const ch of text) if (IDEOGRAPH.test(ch)) seen.add(ch)
  return [...seen]
}

/** The first `max` distinct kanji of `text` with their entries (undefined when the dictionary lacks one). */
export function lookupKanji(
  text: string,
  dict: Map<string, KanjiEntry>,
  max = 12,
): { char: string; entry?: KanjiEntry }[] {
  return kanjiIn(text)
    .slice(0, max)
    .map((char) => ({ char, entry: dict.get(char) }))
}

let loading: Promise<Map<string, KanjiEntry>> | undefined

/**
 * Concurrent lookups share both requests and the merged map. A failed load can be retried.
 * Document-relative URLs match the service worker's precache even on a subpath.
 */
export function loadKanjiDict(fetchFn: typeof fetch = (input, init) => fetch(input, init)): Promise<Map<string, KanjiEntry>> {
  loading ??= fetchDict(fetchFn).catch((err: unknown) => {
    loading = undefined
    throw err instanceof Error ? err : new Error(String(err))
  })
  return loading
}

async function fetchFile<T>(fetchFn: typeof fetch, name: string): Promise<T> {
  const res = await fetchFn(new URL(`kanji_dict/${name}`, document.baseURI).href)
  if (!res.ok) throw new Error(`Không tải được dữ liệu Hán tự (HTTP ${res.status})`)
  return res.json()
}

async function fetchDict(fetchFn: typeof fetch): Promise<Map<string, KanjiEntry>> {
  const [entries, extra] = await Promise.all([
    fetchFile<Omit<KanjiEntry, 'source'>[]>(fetchFn, 'mazii_kanji.json'),
    fetchFile<Record<string, ExtraEntry>>(fetchFn, 'kanjidic2_extra.json'),
  ])
  if (!Array.isArray(entries) || !entries.length) throw new Error('Dữ liệu Hán tự không hợp lệ')
  const dict = new Map<string, KanjiEntry>()
  for (const entry of entries) {
    if (
      !entry?.kanji ||
      dict.has(entry.kanji) ||
      typeof entry.han_viet !== 'string' ||
      typeof entry.meaning !== 'string' ||
      !Array.isArray(entry.composition) ||
      !Array.isArray(entry.examples) ||
      !Array.isArray(entry.top_comments)
    ) {
      throw new Error('Dữ liệu Hán tự không hợp lệ')
    }
    dict.set(entry.kanji, { ...entry, source: 'mazii' })
  }

  if (!extra || typeof extra !== 'object' || Array.isArray(extra)) throw new Error('Dữ liệu Hán tự không hợp lệ')
  for (const [kanji, row] of Object.entries(extra)) {
    // A future Mazii update can add a character already present in the supplement.
    if (dict.has(kanji)) continue
    if (!Array.isArray(row) || row.length !== 5) throw new Error('Dữ liệu Hán tự không hợp lệ')
    const [hanViet, on, kun, meanings, strokes] = row
    dict.set(kanji, {
      source: 'kanjidic2',
      kanji,
      level: null,
      stroke_count: String(strokes),
      han_viet: hanViet.join(', ').toLocaleUpperCase('vi'),
      onyomi: on.join(' ') || null,
      kunyomi: kun.join(' ') || null,
      meaning: meanings.join('\n'),
      composition: [],
      examples: [],
      top_comments: [],
    })
  }
  return dict
}
