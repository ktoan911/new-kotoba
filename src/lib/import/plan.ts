import type { Deck, Note } from '../../db/types'
import { deckPath, findDeckByPath, splitPath } from '../decks'
import type { ImportItem } from './types'

/** Import planning and duplicate policies (TK §8.5): pure, the same plan drives the preview and the write. */

export type SameDeckPolicy = 'update' | 'skip'
export type OtherDeckPolicy = 'keep' | 'move' | 'copy'

export interface ImportTarget {
  deckId?: string
  newDeck?: { name: string; parentId?: string }
}

/** An existing deck, or one to create: `newDeckName` is a path ("N3 › Bài 5") under `parentId` (root if absent). */
export type DeckRef = { deckId: string } | { newDeckName: string; parentId?: string }

export interface PlannedWrite {
  item: ImportItem
  deckRef: DeckRef
  existingNoteId?: string
}

export interface ImportPlan {
  create: PlannedWrite[]
  update: PlannedWrite[]
  move: PlannedWrite[]
  skipped: { item: ImportItem; reason: string }[]
  errors: ImportItem[]
  newDecks: { name: string; parentId?: string }[]
  /** Items whose word already lives only in another deck (counted whatever the policy). */
  otherDeckConflicts: number
}

export interface PlanContext {
  target: ImportTarget
  decks: Deck[]
  notes: Note[]
  sameDeck: SameDeckPolicy
  otherDeck: OtherDeckPolicy
  /**
   * Ids of the notes that are readings blocks (they have a `kanjiReadings` card; `Note` stores no kind).
   * Absent: every note is matched as a word.
   */
  readingsBlockNoteIds?: Set<string>
}

/** Meaning stored on a readings-block note (TK §6.2): this prefix + the dotted readings. */
export const READINGS_MEANING_PREFIX = 'Cách đọc: '

const SEP = ' › '

/** Duplicate key: a readings block by its kanji, any other item by word + reading (dots already removed). */
export function dedupeKey(item: { kind: 'word' | 'kanjiReadings'; word: string; reading: string }): string {
  return item.kind === 'kanjiReadings' ? `k:${item.word}` : `w:${item.word}|${item.reading}`
}

function noteKey(n: Note, readingsBlockNoteIds: Set<string> | undefined): string {
  const kind = readingsBlockNoteIds?.has(n.id) ? 'kanjiReadings' : 'word'
  return dedupeKey({ kind, word: n.word, reading: n.reading })
}

const newDeckRef = (name: string, parentId: string | undefined): DeckRef =>
  parentId === undefined ? { newDeckName: name } : { newDeckName: name, parentId }

function resolveTarget(target: ImportTarget, decks: Deck[]): DeckRef {
  if (target.deckId !== undefined) return { deckId: target.deckId }
  if (target.newDeck === undefined) throw new Error('Chưa chọn tập để nhập vào.')
  const name = target.newDeck.name.trim()
  const parentId = target.newDeck.parentId
  const same = decks.find((d) => d.name.trim() === name && d.parentId === parentId)
  return same ? { deckId: same.id } : newDeckRef(name, parentId)
}

/** Resolves an item's `deck` path, memoised per path; missing decks hang under their deepest existing ancestor. */
function itemDeckResolver(decks: Deck[]): (path: string) => DeckRef | undefined {
  const byPath = new Map<string, Deck>()
  for (const d of decks) {
    const p = deckPath(decks, d.id)
    if (!byPath.has(p)) byPath.set(p, d)
  }
  const memo = new Map<string, DeckRef | undefined>()
  return (path) => {
    if (memo.has(path)) return memo.get(path)
    const parts = splitPath(path)
    let ref: DeckRef | undefined
    if (parts.length > 0) {
      const found = findDeckByPath(decks, path)
      if (found) {
        ref = { deckId: found.id }
      } else {
        let k = parts.length - 1
        while (k > 0 && !byPath.has(parts.slice(0, k).join(SEP))) k--
        ref = newDeckRef(parts.slice(k).join(SEP), byPath.get(parts.slice(0, k).join(SEP))?.id)
      }
    }
    memo.set(path, ref)
    return ref
  }
}

export function planImport(items: ImportItem[], ctx: PlanContext): ImportPlan {
  const plan: ImportPlan = {
    create: [],
    update: [],
    move: [],
    skipped: [],
    errors: [],
    newDecks: [],
    otherDeckConflicts: 0,
  }

  const newDeckKeys = new Set<string>()
  const listNewDeck = (ref: DeckRef) => {
    if (!('newDeckName' in ref)) return
    const key = `${ref.parentId ?? ''}\u0000${ref.newDeckName}`
    if (newDeckKeys.has(key)) return
    newDeckKeys.add(key)
    const { newDeckName: name, parentId } = ref
    plan.newDecks.push(parentId === undefined ? { name } : { name, parentId })
  }

  const target = resolveTarget(ctx.target, ctx.decks)
  // The user asked for this deck, so it is created even if every item ends up skipped.
  listNewDeck(target)
  const itemDeck = itemDeckResolver(ctx.decks)

  const notesByKey = new Map<string, Note[]>()
  for (const n of ctx.notes) {
    const key = noteKey(n, ctx.readingsBlockNoteIds)
    const list = notesByKey.get(key)
    if (list) list.push(n)
    else notesByKey.set(key, [n])
  }

  const lastInFile = new Map<string, ImportItem>()
  for (const it of items) if (it.status !== 'error') lastInFile.set(dedupeKey(it), it)

  const deckLabels = new Map<string, string>()
  const deckLabel = (id: string) => {
    let label = deckLabels.get(id)
    if (label === undefined) {
      label = deckPath(ctx.decks, id) || 'khác'
      deckLabels.set(id, label)
    }
    return label
  }

  for (const it of items) {
    if (it.status === 'error') {
      plan.errors.push(it)
      continue
    }
    const key = dedupeKey(it)
    const last = lastInFile.get(key)
    if (last !== it) {
      plan.skipped.push({ item: it, reason: `Trùng với dòng ${last?.index} trong file` })
      continue
    }

    const deckRef = (it.deck !== undefined ? itemDeck(it.deck) : undefined) ?? target
    const matches = notesByKey.get(key) ?? []
    const inTarget = 'deckId' in deckRef ? matches.find((n) => n.deckId === deckRef.deckId) : undefined
    if (inTarget) {
      if (ctx.sameDeck === 'skip') plan.skipped.push({ item: it, reason: 'Đã có trong tập này, bỏ qua' })
      else plan.update.push({ item: it, deckRef, existingNoteId: inTarget.id })
      continue
    }

    const elsewhere = matches[0]
    if (elsewhere) {
      plan.otherDeckConflicts++
      if (ctx.otherDeck === 'keep') {
        const reason = `Đã có ở tập "${deckLabel(elsewhere.deckId)}", giữ ở tập cũ`
        plan.skipped.push({ item: it, reason })
        continue
      }
      if (ctx.otherDeck === 'move') {
        listNewDeck(deckRef)
        plan.move.push({ item: it, deckRef, existingNoteId: elsewhere.id })
        continue
      }
    }
    listNewDeck(deckRef)
    plan.create.push({ item: it, deckRef })
  }
  return plan
}
