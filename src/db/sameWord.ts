import type { KotobaDB } from './db'
import { deckPath } from '../lib/decks'

/** A card that already holds a word, and the deck it is in. */
export interface SameWord {
  noteId: string
  deckId: string
  /** "N5 › Bài 2" */
  path: string
  back: string
}

/** The word of a front: its first line, whatever the width of its letters, without spaces or ～. */
export const wordKey = (front: string): string =>
  front.trim().split('\n')[0].normalize('NFKC').replace(/[\s~〜～]/g, '').toLowerCase()

/**
 * Every word of Kho từ (archived decks too) → the cards holding it, by `wordKey`. Both reads start before the
 * first `await`, so it works inside a live query (README "Quyết định").
 */
export function loadWordOwners(d: KotobaDB): Promise<Map<string, SameWord[]>> {
  return Promise.all([d.decks.toArray(), d.notes.toArray()]).then(([decks, notes]) => {
    const paths = new Map(decks.map((x) => [x.id, deckPath(decks, x.id)]))
    const owners = new Map<string, SameWord[]>()
    for (const n of notes) {
      const key = wordKey(n.front)
      if (!key) continue
      const one = { noteId: n.id, deckId: n.deckId, path: paths.get(n.deckId) ?? '', back: n.back }
      const list = owners.get(key)
      if (list) list.push(one)
      else owners.set(key, [one])
    }
    // By deck name: the table's own order follows random ids.
    for (const list of owners.values()) if (list.length > 1) list.sort((a, b) => a.path.localeCompare(b.path, 'vi', { numeric: true }))
    return owners
  })
}

/** The cards that already hold the word of `front`, except card `exceptId`. */
export async function findSameWord(d: KotobaDB, front: string, exceptId?: string): Promise<SameWord[]> {
  const key = wordKey(front)
  if (!key) return []
  return loadWordOwners(d).then((m) => (m.get(key) ?? []).filter((x) => x.noteId !== exceptId))
}

/** "N5 › Bài 2, N4": the decks of `same`, each once, the first `max` by name. */
export function deckNames(same: readonly SameWord[], max = 3): string {
  const paths = [...new Set(same.map((x) => x.path))]
  return paths.slice(0, max).join(', ') + (paths.length > max ? ` và ${paths.length - max} tập khác` : '')
}
