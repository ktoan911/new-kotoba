import type { KotobaDB } from './db'
import { deleteNotes, moveNotes } from './notes'
import { getSettings, saveSettings } from './settings'
import type { Deck } from './types'
import { ancestorIds, deckPath, subtreeIds } from '../lib/decks'
import { newId } from '../lib/ids'
import { nextDayStart } from '../lib/srs/day'

/** Deck management (§4 "Tập thẻ", TK §9 "Kho từ"): every mutation runs in one transaction. */

export interface DeckInput {
  name: string
  parentId?: string
  description?: string
  color?: string
  newPerDay?: number
}

export type DeckWithCounts = Deck & { path: string; noteCount: number; dueCount: number }

/** Trimmed deck name; `›` separates deck paths ("N3 › Bài 5"), so a name cannot contain it. */
function checkName(name: string): string {
  const trimmed = name.trim()
  if (trimmed === '') throw new Error('Tên tập đang trống.')
  if (trimmed.includes('›')) throw new Error('Tên tập không được chứa dấu ›.')
  return trimmed
}

const OPTIONAL_KEYS = ['parentId', 'description', 'color', 'newPerDay'] as const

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

/** Touches only `decks`, so `applyImportPlan` can call it inside its own transaction. */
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

/** Moves the source's notes and child decks into the target, then deletes the source. */
export async function mergeDecks(d: KotobaDB, sourceId: string, targetId: string): Promise<void> {
  if (sourceId === targetId) throw new Error('Không thể gộp một tập vào chính nó.')
  await d.transaction('rw', [d.decks, d.notes, d.meta], async () => {
    await mustGet(d, sourceId, 'Không tìm thấy tập cần gộp.')
    await mustGet(d, targetId, 'Không tìm thấy tập đích.')
    const decks = await d.decks.toArray()
    if (ancestorIds(decks, targetId).includes(sourceId)) {
      throw new Error('Không thể gộp một tập vào tập con của nó.')
    }
    await moveNotes(d, await d.notes.where('deckId').equals(sourceId).primaryKeys(), targetId)
    await d.decks.where('parentId').equals(sourceId).modify({ parentId: targetId })
    await d.decks.delete(sourceId)
    await unselect(d, new Set([sourceId]))
  })
}

/**
 * Deletes a deck and its whole subtree (archived decks included). `delete` removes their notes with cards
 * and review logs (KanjiNote rows stay: they hold keyword and story); `move` sends every note to `targetId`
 * with cards and logs untouched.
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
 * Every deck (archived ones too) with its path and the counts of its whole subtree. Due = cards not suspended,
 * not buried, in review or learning (not New), with `due` before the next study-day start.
 */
export async function listDecksWithCounts(d: KotobaDB, now = Date.now()): Promise<DeckWithCounts[]> {
  return d.transaction('r', [d.decks, d.notes, d.cards, d.meta], async () => {
    const { dayStartsAt } = await getSettings(d)
    const dayEnd = nextDayStart(now, dayStartsAt)
    const decks = await d.decks.toArray()

    const deckOfNote = new Map<string, string>()
    const notes = new Map<string, number>()
    await d.notes.each((n) => {
      deckOfNote.set(n.id, n.deckId)
      notes.set(n.deckId, (notes.get(n.deckId) ?? 0) + 1)
    })
    const due = new Map<string, number>()
    await d.cards.each((c) => {
      const buried = c.buriedUntil !== undefined && c.buriedUntil > now
      if (c.suspended || buried || c.fsrs.state === 0 || c.fsrs.due >= dayEnd) return
      const deckId = deckOfNote.get(c.noteId)
      if (deckId !== undefined) due.set(deckId, (due.get(deckId) ?? 0) + 1)
    })

    const sum = (counts: Map<string, number>, ids: Set<string>) => {
      let total = 0
      for (const id of ids) total += counts.get(id) ?? 0
      return total
    }
    return decks.map((deck) => {
      const tree = subtreeIds(decks, [deck.id], { includeArchived: true })
      return { ...deck, path: deckPath(decks, deck.id), noteCount: sum(notes, tree), dueCount: sum(due, tree) }
    })
  })
}
