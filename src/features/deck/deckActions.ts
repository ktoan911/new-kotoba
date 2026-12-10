import type { KotobaDB } from '../../db/db'
import { exportDeckTsv } from '../../db/importService'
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

/** Downloads the cards Kho từ shows for the deck (its tree), oldest first, as a `.tsv` file. */
export async function exportDeck(d: KotobaDB, deckId: string): Promise<void> {
  const decks = await d.decks.toArray()
  const text = await exportDeckTsv(d, deckId)
  downloadText(`${fileSlug(deckPath(decks, deckId))}.tsv`, text, 'text/tab-separated-values;charset=utf-8')
}
