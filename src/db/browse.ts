import type { KotobaDB } from './db'
import { withDefaults } from './settings'
import type { Note, Settings } from './types'
import { deckTreeIds, subtreeIds } from '../lib/decks'
import { starredOnlyDeckIds } from '../lib/starred'

/**
 * The notes of "Lật thẻ tự do", oldest first, suspended ones included. With a deck id: that deck and its
 * descendants (the same decks Kho từ counts). Without: the decks of `settings.selectedDeckIds` with their
 * subdecks, or every non-archived deck when none is selected. A deck in "Chỉ học từ gắn sao" gives its
 * starred notes only; `starred` keeps only starred notes in every deck.
 * All reads start before the first `await`, so it works inside a live query (README "Quyết định").
 */
export function loadBrowseNotes(
  d: KotobaDB,
  deckId?: string,
  opts: { starred?: boolean; now?: number } = {},
): Promise<Note[]> {
  const now = opts.now ?? Date.now()
  return Promise.all([d.meta.get('settings'), d.decks.toArray(), d.notes.toArray()]).then(([row, decks, notes]) => {
    const { selectedDeckIds } = withDefaults(row?.value as Partial<Settings> | undefined)
    let ids: Set<string>
    if (deckId !== undefined) ids = deckTreeIds(decks, deckId)
    else if (selectedDeckIds.length > 0) ids = subtreeIds(decks, selectedDeckIds)
    else ids = subtreeIds(decks, decks.map((x) => x.id))
    const only = starredOnlyDeckIds(decks, now)
    const shown = (n: Note) => n.starredAt !== undefined || (!opts.starred && !only.has(n.deckId))
    return notes.filter((n) => ids.has(n.deckId) && shown(n)).sort((a, b) => a.createdAt - b.createdAt)
  })
}
