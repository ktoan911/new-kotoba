/**
 * Requirements §10: the UI reaches dictionary, handwriting, mnemonic and sentence-check features
 * only through these interfaces, so an AI-backed provider can be plugged in later without
 * rewriting screens. A provider returning `null` means "hide the feature".
 */

export interface LookupEntry {
  word: string
  reading: string
  meanings: string[]
}

export interface LookupResult {
  query: string
  entries: LookupEntry[]
}

export interface StrokePoint {
  x: number
  y: number
}

/** One pen stroke: the points from pen-down to pen-up. */
export type Stroke = StrokePoint[]

export interface CheckResult {
  ok: boolean
  corrected?: string
  notes: string[]
}

export interface DictionaryProvider {
  lookup(q: string): Promise<LookupResult>
}

export interface HandwritingProvider {
  recognize(strokes: Stroke[]): Promise<string[]>
}

export interface MnemonicProvider {
  suggest(kanji: string): Promise<string | null>
}

export interface SentenceChecker {
  check(sentence: string, targetWords: string[]): Promise<CheckResult | null>
}

/** Phase 1 has no dictionary data; phase 2 replaces this with the offline JMdict provider. */
export const emptyDictionaryProvider: DictionaryProvider = {
  lookup: async (q) => ({ query: q, entries: [] }),
}

/** Phase 1 has no recognizer; phase 2 replaces this with KanjiCanvas. */
export const emptyHandwritingProvider: HandwritingProvider = {
  recognize: async () => [],
}

/** Phase 3 fills this in with radical-name templates; until then it suggests nothing. */
export const templateMnemonicProvider: MnemonicProvider = {
  suggest: async () => null,
}

export const nullSentenceChecker: SentenceChecker = {
  check: async () => null,
}
