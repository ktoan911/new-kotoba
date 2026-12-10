/** Offline kanji dictionary (spec §5.5): public/data/kanji.json, built from KANJIDIC2 by scripts/build-kanji.mjs. */
export interface KanjiEntry {
  char: string
  /** Lowercase; shown in capitals. */
  hanViet: string[]
  on: string[]
  kun: string[]
  /** English. */
  meanings: string[]
  strokes: number
}

type RawEntry = [hanViet: string[], on: string[], kun: string[], meanings: string[], strokes: number]

const DATA_PATH = 'data/kanji.json'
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
 * Fetches the dictionary once and keeps it in memory; concurrent calls share the request. A failed load is
 * forgotten, so a later call retries. The URL is relative to the document (base './', HashRouter), so the
 * service worker's precached copy answers offline.
 */
export function loadKanjiDict(fetchFn: typeof fetch = (input, init) => fetch(input, init)): Promise<Map<string, KanjiEntry>> {
  loading ??= fetchDict(fetchFn).catch((err: unknown) => {
    loading = undefined
    throw err instanceof Error ? err : new Error(String(err))
  })
  return loading
}

async function fetchDict(fetchFn: typeof fetch): Promise<Map<string, KanjiEntry>> {
  const res = await fetchFn(new URL(DATA_PATH, document.baseURI).href)
  if (!res.ok) throw new Error(`Không tải được dữ liệu Hán tự (HTTP ${res.status})`)
  const raw = (await res.json()) as Record<string, RawEntry>
  const dict = new Map<string, KanjiEntry>()
  for (const [char, [hanViet, on, kun, meanings, strokes]] of Object.entries(raw)) {
    dict.set(char, { char, hanViet, on, kun, meanings, strokes })
  }
  return dict
}
