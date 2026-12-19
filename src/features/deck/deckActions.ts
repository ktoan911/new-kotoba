import type { KotobaDB } from '../../db/db'
import { exportDeckTsv } from '../../db/importService'
import { seenWords, seenWordsText } from '../../db/seenWords'
import type { Deck } from '../../db/types'
import { deckPath } from '../../lib/decks'
import { downloadText } from '../../lib/download'

export { deckTreeIds } from '../../lib/decks'

/** A deck as lists and pickers show it. */
export interface DeckOption {
  id: string
  path: string
}

const collator = new Intl.Collator('vi', { numeric: true, sensitivity: 'base' })

/** Decks as picker options, sorted by path. */
export function deckOptions(decks: Deck[]): DeckOption[] {
  return decks
    .map((x) => ({ id: x.id, path: deckPath(decks, x.id) }))
    .sort((a, b) => collator.compare(a.path, b.path))
}

/** A file name from a deck path: "N3 › Bài 5" → "N3-Bài-5" (letters with Vietnamese accents are kept). */
export function fileSlug(path: string): string {
  const slug = path
    .normalize('NFC')
    .replace(/[›\\/:*?"<>|\p{Cc}]/gu, ' ')
    .trim()
    .replace(/\s+/g, '-')
  return slug === '' ? 'tap' : slug
}

/**
 * "Xuất từ đã học (.txt)": downloads the words of the deck (its tree) already met, with their meaning, in
 * the order they were first studied. Returns how many words it wrote; with none it downloads nothing.
 */
export async function exportSeenWords(d: KotobaDB, deckId: string, now = new Date()): Promise<number> {
  const decks = await d.decks.toArray()
  const path = deckPath(decks, deckId)
  const { words, total } = await seenWords(d, deckId)
  if (words.length === 0) return 0
  downloadText(`${fileSlug(path)}-tu-da-hoc.txt`, seenWordsText(path, words, total, now), 'text/plain;charset=utf-8')
  return words.length
}

/** Downloads the cards Kho từ shows for the deck (its tree), oldest first, as a `.tsv` file. */
export async function exportDeck(d: KotobaDB, deckId: string): Promise<void> {
  const decks = await d.decks.toArray()
  // A BOM, so Excel (which otherwise guesses the local code page) opens Japanese and Vietnamese correctly;
  // the import skips it.
  const text = `\uFEFF${await exportDeckTsv(d, deckId)}`
  downloadText(`${fileSlug(deckPath(decks, deckId))}.tsv`, text, 'text/tab-separated-values;charset=utf-8')
}
