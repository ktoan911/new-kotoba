import { toHiragana } from '../../ai/wordUse'
import type { KanjiEntry } from '../kanji/dict'

/**
 * Tra từ, offline: the words of the Mazii examples in the bundled kanji dictionary (about 20,000 words
 * with reading, Hán Việt and Vietnamese meaning), searched by word, by reading (any kana), or by meaning.
 */

export interface WordEntry {
  word: string
  reading: string
  hanViet: string
  /** meanings from every kanji that lists the word, without repeats */
  meanings: string[]
}

export interface WordIndex {
  entries: WordEntry[]
}

export const RESULTS_MAX = 30

/** NFKC, trimmed, without a trailing full stop or the spaces Mazii leaves before one. */
const clean = (s: string) => s.normalize('NFKC').replace(/\s*[.。]\s*$/, '').trim()

/** Vietnamese without its marks (and đ → d), lower case: "Học" → "hoc". */
export function foldVi(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
}

const JAPANESE = /[぀-ヿㇰ-ㇿ㐀-䶿一-鿿豈-﫿々ｦ-ﾟ]/

export function buildWordIndex(dict: ReadonlyMap<string, KanjiEntry>): WordIndex {
  const byKey = new Map<string, WordEntry>()
  for (const k of dict.values()) {
    for (const ex of k.examples ?? []) {
      const word = clean(ex.word)
      const reading = clean(ex.reading)
      const meaning = clean(ex.meaning)
      if (!word || !JAPANESE.test(word)) continue
      const key = `${word}\t${reading}`
      const found = byKey.get(key)
      if (found) {
        if (meaning && !found.meanings.includes(meaning)) found.meanings.push(meaning)
      } else {
        byKey.set(key, { word, reading, hanViet: clean(ex.han_viet), meanings: meaning ? [meaning] : [] })
      }
    }
  }
  return { entries: [...byKey.values()] }
}

/**
 * Words for `query`: Japanese is matched on the word and its reading (exact, then starting with, then
 * containing); anything else on the Vietnamese meaning, with or without marks (whole words first).
 */
export function searchWords(index: WordIndex, query: string, max = RESULTS_MAX): WordEntry[] {
  const q = query.normalize('NFKC').trim()
  if (!q) return []
  // score: how well it matches (lower is better); tie: then the shorter (word, or meaning text) first
  const scored: { e: WordEntry; score: number; tie: number }[] = []
  if (JAPANESE.test(q)) {
    const kana = toHiragana(q)
    for (const e of index.entries) {
      const reading = toHiragana(e.reading)
      let score = -1
      if (e.word === q || reading === kana) score = 0
      else if (e.word.startsWith(q) || reading.startsWith(kana)) score = 1
      else if (e.word.includes(q)) score = 2
      if (score >= 0) scored.push({ e, score, tie: e.word.length })
    }
  } else {
    const lower = q.toLowerCase()
    const folded = foldVi(q)
    const marked = folded !== lower
    const word = new RegExp(`(^|[^\\p{L}])${folded.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}])`, 'u')
    for (const e of index.entries) {
      const text = e.meanings.join('; ')
      const t = text.toLowerCase()
      const f = foldVi(text)
      // With marks typed, the marks must match ("học" is not "hộc"); without, any.
      if (!(marked ? t.includes(lower) : f.includes(folded))) continue
      const exact = e.meanings.some((m) => (marked ? m.toLowerCase() === lower : foldVi(m) === folded))
      scored.push({ e, score: exact ? 0 : word.test(f) ? 1 : 2, tie: text.length })
    }
  }
  return scored
    .sort((a, b) => a.score - b.score || a.tie - b.tie || a.e.word.localeCompare(b.e.word, 'ja'))
    .slice(0, max)
    .map((x) => x.e)
}

/** The back of a card made from a word: "reading · meaning" (the reading left out when it is the word). */
export function wordBack(e: { word: string; reading: string; meanings: string[] }): string {
  const meaning = e.meanings.join('; ')
  return e.reading && e.reading !== e.word ? `${e.reading} · ${meaning}` : meaning
}
