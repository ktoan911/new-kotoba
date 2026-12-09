import type { KotobaDB } from '../../db/db'
import { loadPlanContext } from '../../db/importService'
import type { Deck } from '../../db/types'
import { ancestorIds, deckPath, subtreeIds } from '../../lib/decks'
import { exportDeckJson } from '../../lib/export/deckJson'
import { exportFreeText } from '../../lib/export/freeText'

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

/**
 * The decks whose words belong to a deck in Kho từ: the subtree "Học" studies (archived subdecks left out),
 * or the whole subtree for an archived deck — the same rule as `listDecksWithCounts`' word count.
 */
export function deckTreeIds(decks: Deck[], id: string): Set<string> {
  const byId = new Map(decks.map((x) => [x.id, x]))
  const deck = byId.get(id)
  if (!deck) return new Set()
  const archived = deck.archived || ancestorIds(decks, id).some((a) => byId.get(a)?.archived)
  return subtreeIds(decks, [id], { includeArchived: archived })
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

/** Saves `text` as a download through a temporary `<a download>`. */
export function downloadText(fileName: string, text: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  a.hidden = true
  document.body.append(a)
  a.click()
  a.remove()
  // Revoke later: some browsers start reading the blob only after the click handler returns.
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/** Exports the words Kho từ shows for the deck (its tree), oldest first, as JSON or free text. */
export async function exportDeck(d: KotobaDB, deckId: string, format: 'json' | 'text'): Promise<void> {
  const { decks, notes, readingsBlockNoteIds } = await loadPlanContext(d)
  const tree = deckTreeIds(decks, deckId)
  const words = notes.filter((n) => tree.has(n.deckId)).sort((a, b) => a.createdAt - b.createdAt)
  const path = deckPath(decks, deckId)
  if (format === 'json') {
    downloadText(`${fileSlug(path)}.json`, exportDeckJson(path, words, readingsBlockNoteIds), 'application/json')
  } else {
    downloadText(`${fileSlug(path)}.txt`, exportFreeText(words, readingsBlockNoteIds), 'text/plain;charset=utf-8')
  }
}
