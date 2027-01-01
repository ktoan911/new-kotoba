import type { KotobaDB } from './db'
import { deleteNotes, moveNotes } from './notes'
import { getSettings, saveSettings } from './settings'
import type { Card, Deck, Note, Settings } from './types'
import { ancestorIds, deckPath, subtreeIds } from '../lib/decks'
import { newId } from '../lib/ids'
import { nextDayStart } from '../lib/srs/day'
import { starredOnlyDeckIds, starredReviewToday } from '../lib/starred'

/** Deck management (§4 "Tập thẻ", TK §9 "Kho từ"): every mutation runs in one transaction. */

export interface DeckInput {
  name: string
  parentId?: string
  description?: string
  color?: string
  newPerDay?: number
}

/** Counts include subdecks. `learntCount`: notes answered at least once in Học (not New). `starredCount`: notes with a star (☆). */
export type DeckWithCounts = Deck & { path: string; noteCount: number; learntCount: number; dueCount: number; starredCount: number }

/** Trimmed deck name; `›` separates deck paths ("N3 › Bài 5"), so a name cannot contain it. */
function checkName(name: string): string {
  const trimmed = name.trim()
  if (trimmed === '') throw new Error('Tên tập đang trống.')
  if (trimmed.includes('›')) throw new Error('Tên tập không được chứa dấu ›.')
  return trimmed
}

const OPTIONAL_KEYS = ['parentId', 'description', 'color', 'newPerDay', 'starredOnlyUntil'] as const

/** Removes optional keys set to `undefined`, so a cleared field is absent from the stored row. */
function dropUndefined(deck: Deck): Deck {
  for (const k of OPTIONAL_KEYS) if (deck[k] === undefined) delete deck[k]
  return deck
}

async function mustGet(d: KotobaDB, id: string, message: string): Promise<Deck> {
  const deck = await d.decks.get(id)
  if (!deck) throw new Error(message)
  return deck
}

/** Drops deleted decks from "Học hôm nay"'s selection; runs inside the caller's transaction (meta). */
async function unselect(d: KotobaDB, deletedIds: Set<string>): Promise<void> {
  const { selectedDeckIds } = await getSettings(d)
  const kept = selectedDeckIds.filter((id) => !deletedIds.has(id))
  if (kept.length !== selectedDeckIds.length) await saveSettings(d, { selectedDeckIds: kept })
}

/** Touches only `decks`, so an import can call it inside its own transaction. */
export async function createDeck(d: KotobaDB, input: DeckInput, now = Date.now()): Promise<Deck> {
  const name = checkName(input.name)
  return d.transaction('rw', d.decks, async () => {
    if (input.parentId !== undefined) await mustGet(d, input.parentId, 'Không tìm thấy tập cha.')
    const deck = dropUndefined({ ...input, id: newId(), name, archived: false, createdAt: now })
    await d.decks.add(deck)
    return deck
  })
}

/**
 * An optional key set to `undefined` clears it: `parentId` moves the deck to the root, `newPerDay` goes back
 * to the global setting.
 */
export async function updateDeck(
  d: KotobaDB,
  id: string,
  patch: Partial<Omit<Deck, 'id' | 'createdAt'>>,
): Promise<void> {
  await d.transaction('rw', d.decks, async () => {
    const current = await mustGet(d, id, 'Không tìm thấy tập.')
    const next = dropUndefined({
      ...current,
      ...patch,
      id,
      name: checkName(patch.name ?? current.name),
      archived: patch.archived ?? current.archived,
      createdAt: current.createdAt,
    })
    if (next.parentId !== undefined && next.parentId !== current.parentId) {
      const decks = await d.decks.toArray()
      if (next.parentId === id || ancestorIds(decks, next.parentId).includes(id)) {
        throw new Error('Không thể đặt tập con làm tập cha')
      }
      await mustGet(d, next.parentId, 'Không tìm thấy tập cha.')
    }
    await d.decks.put(next)
  })
}

/**
 * Moves the source's notes and child decks into the target, then deletes the source. The target may sit in
 * the source's subtree: it then moves up to the source's parent (or the root) first.
 */
export async function mergeDecks(d: KotobaDB, sourceId: string, targetId: string): Promise<void> {
  if (sourceId === targetId) throw new Error('Không thể gộp một tập vào chính nó.')
  await d.transaction('rw', [d.decks, d.notes, d.meta], async () => {
    const source = await mustGet(d, sourceId, 'Không tìm thấy tập cần gộp.')
    await mustGet(d, targetId, 'Không tìm thấy tập đích.')
    const decks = await d.decks.toArray()
    // Merging into a descendant: the target first takes the source's place in the tree.
    if (ancestorIds(decks, targetId).includes(sourceId)) {
      await d.decks.where('id').equals(targetId).modify((t) => {
        if (source.parentId === undefined) delete t.parentId
        else t.parentId = source.parentId
      })
    }
    await moveNotes(d, await d.notes.where('deckId').equals(sourceId).primaryKeys(), targetId)
    await d.decks
      .where('parentId')
      .equals(sourceId)
      .filter((c) => c.id !== targetId)
      .modify({ parentId: targetId })
    await d.decks.delete(sourceId)
    await unselect(d, new Set([sourceId]))
  })
}

/**
 * "Gom nhiều tập thành một": a new deck named `name` takes the chosen decks. `parent` keeps them as they are,
 * as its subdecks (studying the new deck studies them all, and it can have its own Lộ trình); `merge` moves
 * all their words and subdecks into it and deletes them (as "Gộp vào…" one by one). A chosen deck inside
 * another chosen one goes along with it. Returns the new deck's id.
 */
export async function gatherDecks(d: KotobaDB, ids: readonly string[], name: string, mode: 'parent' | 'merge'): Promise<string> {
  const title = name.trim()
  if (!title) throw new Error('Hãy đặt tên cho tập mới.')
  return d.transaction('rw', [d.decks, d.notes, d.meta], async () => {
    const decks = await d.decks.toArray()
    const known = new Set(decks.map((x) => x.id))
    const chosen = [...new Set(ids)].filter((id) => known.has(id))
    const tops = chosen.filter((id) => !ancestorIds(decks, id).some((a) => chosen.includes(a)))
    if (tops.length < 2) throw new Error('Hãy chọn ít nhất hai tập.')
    const target = await createDeck(d, { name: title })
    for (const id of tops) {
      if (mode === 'parent') await d.decks.update(id, { parentId: target.id })
      else await mergeDecks(d, id, target.id)
    }
    return target.id
  })
}

/**
 * Deletes a deck and its whole subtree (archived decks included). `delete` removes their notes with cards
 * and review logs; `move` sends every note to `targetId` with cards and logs untouched.
 */
export async function deleteDeck(
  d: KotobaDB,
  id: string,
  opt: { mode: 'delete' } | { mode: 'move'; targetId: string },
): Promise<void> {
  await d.transaction('rw', [d.decks, d.notes, d.cards, d.reviewLogs, d.meta], async () => {
    await mustGet(d, id, 'Không tìm thấy tập cần xóa.')
    const tree = subtreeIds(await d.decks.toArray(), [id], { includeArchived: true })
    const noteIds = await d.notes.where('deckId').anyOf([...tree]).primaryKeys()
    if (opt.mode === 'move') {
      if (tree.has(opt.targetId)) throw new Error('Không thể chuyển từ vào tập đang bị xóa.')
      await mustGet(d, opt.targetId, 'Không tìm thấy tập để chuyển từ sang.')
      await moveNotes(d, noteIds, opt.targetId)
    } else {
      await deleteNotes(d, noteIds)
    }
    await d.decks.bulkDelete([...tree])
    await unselect(d, tree)
  })
}

/**
 * Every deck (archived ones too) with its path and the counts of its subtree, the same decks "Học" studies:
 * archived descendants are left out. An archived deck (or one under an archived deck) counts its own subtree,
 * archived decks included. Due = cards not suspended, not buried, in review or learning (not New), with
 * `due` before the next study-day start. In "Chỉ học từ gắn sao", due = every starred card Học shows today:
 * New ones too, and review cards not yet reviewed today whatever their `due`.
 */
export async function listDecksWithCounts(d: KotobaDB, now = Date.now()): Promise<DeckWithCounts[]> {
  return d.transaction('r', [d.decks, d.notes, d.cards, d.meta], async () => {
    const settings = await getSettings(d)
    const [decks, notes, cards] = await Promise.all([d.decks.toArray(), d.notes.toArray(), d.cards.toArray()])
    return countDecks(decks, notes, cards, settings, now)
  })
}

/**
 * The pure part of `listDecksWithCounts`, for a live query: it must start every read before its first
 * `await` (README "Quyết định"), which a transaction awaiting `getSettings` does not.
 */
export function countDecks(
  decks: Deck[],
  notes: Pick<Note, 'id' | 'deckId' | 'starredAt'>[],
  cards: Card[],
  { dayStartsAt }: Pick<Settings, 'dayStartsAt'>,
  now: number,
): DeckWithCounts[] {
  const dayEnd = nextDayStart(now, dayStartsAt)

  // In "Chỉ học từ gắn sao", only starred notes are due, and all of them every day (as Học studies them).
  const starredOnly = starredOnlyDeckIds(decks, now)
  const starredMode = new Set<string>()
  const deckOfNote = new Map<string, string>()
  const noteCounts = new Map<string, number>()
  const starredCounts = new Map<string, number>()
  const learntNotes = new Set(cards.filter((c) => c.fsrs.state !== 0).map((c) => c.noteId))
  const learntCounts = new Map<string, number>()
  for (const n of notes) {
    if (n.starredAt !== undefined) starredCounts.set(n.deckId, (starredCounts.get(n.deckId) ?? 0) + 1)
    if (!starredOnly.has(n.deckId) || n.starredAt !== undefined) deckOfNote.set(n.id, n.deckId)
    if (starredOnly.has(n.deckId) && n.starredAt !== undefined) starredMode.add(n.id)
    noteCounts.set(n.deckId, (noteCounts.get(n.deckId) ?? 0) + 1)
    if (learntNotes.has(n.id)) learntCounts.set(n.deckId, (learntCounts.get(n.deckId) ?? 0) + 1)
  }
  const due = new Map<string, number>()
  for (const c of cards) {
    const buried = c.buriedUntil !== undefined && c.buriedUntil > now
    if (c.suspended || buried) continue
    if (starredMode.has(c.noteId)) {
      const learning = c.fsrs.state === 1 || c.fsrs.state === 3
      const today = c.fsrs.state === 0 || c.fsrs.due < dayEnd || (!learning && starredReviewToday(c.fsrs.last_review, now, dayStartsAt))
      if (!today) continue
    } else if (c.fsrs.state === 0 || c.fsrs.due >= dayEnd) continue
    const deckId = deckOfNote.get(c.noteId)
    if (deckId !== undefined) due.set(deckId, (due.get(deckId) ?? 0) + 1)
  }

  const sum = (counts: Map<string, number>, ids: Set<string>) => {
    let total = 0
    for (const id of ids) total += counts.get(id) ?? 0
    return total
  }
  const byId = new Map(decks.map((x) => [x.id, x]))
  const archived = (deck: Deck) => deck.archived || ancestorIds(decks, deck.id).some((a) => byId.get(a)!.archived)
  return decks.map((deck) => {
    const tree = subtreeIds(decks, [deck.id], { includeArchived: archived(deck) })
    return {
      ...deck,
      path: deckPath(decks, deck.id),
      noteCount: sum(noteCounts, tree),
      learntCount: sum(learntCounts, tree),
      dueCount: sum(due, tree),
      starredCount: sum(starredCounts, tree),
    }
  })
}
