import type { Deck } from '../db/types'

const SEP = ' › '

/**
 * Ids of the given decks and all their descendants, skipping archived decks and everything under them
 * (a root under an archived deck included). `includeArchived` keeps them all, e.g. to delete a whole tree.
 */
export function subtreeIds(
  decks: Deck[],
  rootIds: string[],
  opts: { includeArchived?: boolean } = {},
): Set<string> {
  const byId = new Map(decks.map((d) => [d.id, d]))
  const skip = (d: Deck) => !opts.includeArchived && d.archived
  const children = new Map<string, Deck[]>()
  for (const d of decks) {
    if (d.parentId === undefined) continue
    const list = children.get(d.parentId)
    if (list) list.push(d)
    else children.set(d.parentId, [d])
  }
  const out = new Set<string>()
  const stack = rootIds
    .map((id) => byId.get(id))
    .filter((d): d is Deck => d !== undefined)
    .filter((d) => !ancestorIds(decks, d.id).some((a) => skip(byId.get(a)!)))
  while (stack.length > 0) {
    const d = stack.pop()!
    if (skip(d) || out.has(d.id)) continue
    out.add(d.id)
    stack.push(...(children.get(d.id) ?? []))
  }
  return out
}

/** Ancestor ids of a deck, from its parent up to the root. */
export function ancestorIds(decks: Deck[], id: string): string[] {
  const byId = new Map(decks.map((d) => [d.id, d]))
  const out: string[] = []
  let parentId = byId.get(id)?.parentId
  while (parentId !== undefined && byId.has(parentId) && !out.includes(parentId) && parentId !== id) {
    out.push(parentId)
    parentId = byId.get(parentId)!.parentId
  }
  return out
}

/** Display path from the root, e.g. `"N3 › Bài 5"`. */
export function deckPath(decks: Deck[], id: string): string {
  const byId = new Map(decks.map((d) => [d.id, d]))
  return [...ancestorIds(decks, id).reverse(), id]
    .map((i) => byId.get(i)?.name ?? '')
    .join(SEP)
}

/** Names along a deck path ("Cha › Con"), trimmed, empty parts dropped. */
export const splitPath = (path: string) =>
  path
    .split('›')
    .map((p) => p.trim())
    .filter((p) => p !== '')

/** Finds a deck by its full path ("Cha › Con") or, failing that, by a single name. */
export function findDeckByPath(decks: Deck[], path: string): Deck | undefined {
  const wanted = splitPath(path).join(SEP)
  if (wanted === '') return undefined
  const exact = decks.find((d) => deckPath(decks, d.id) === wanted)
  if (exact) return exact
  return wanted.includes(SEP) ? undefined : decks.find((d) => d.name.trim() === wanted)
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
