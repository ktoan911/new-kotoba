import type { KotobaDB } from './db'
import { addNote, moveNotes, updateNote, type NoteInput } from './notes'
import type { Deck, Note } from './types'
import { findDeckByPath, splitPath } from '../lib/decks'
import { newId } from '../lib/ids'
import { normalizeJson } from '../lib/import/normalizeJson'
import {
  planImport,
  READINGS_MEANING_PREFIX,
  type DeckRef,
  type ImportPlan,
  type PlanContext,
} from '../lib/import/plan'
import type { ImportItem } from '../lib/import/types'
import sampleN5 from '../../public/samples/sample-n5.json?raw'

/** Writes an import plan (TK §8.5) in one transaction: any failure leaves the database untouched. */

const SAMPLE_N5_DECK = 'Mẫu N5'

/** Inserts a deck row. Task 10 replaces this with `createDeck`. */
async function createDeckRow(d: KotobaDB, name: string, parentId: string | undefined, now: number): Promise<string> {
  const deck: Deck = { id: newId(), name, archived: false, createdAt: now }
  if (parentId !== undefined) deck.parentId = parentId
  await d.decks.add(deck)
  return deck.id
}

/** Turns deck refs into ids, creating each missing (parent, name) deck once and reusing existing ones. */
async function deckResolver(d: KotobaDB, now: number) {
  const decks = await d.decks.toArray()
  const ids = new Set(decks.map((x) => x.id))
  const key = (name: string, parentId: string | undefined) => `${parentId ?? ''}\u0000${name}`
  const byParentAndName = new Map<string, string>()
  for (const x of decks) {
    const k = key(x.name.trim(), x.parentId)
    if (!byParentAndName.has(k)) byParentAndName.set(k, x.id)
  }
  const mustExist = (id: string) => {
    if (!ids.has(id)) throw new Error('Không tìm thấy tập để nhập vào, chưa ghi gì cả.')
    return id
  }
  return async (ref: DeckRef): Promise<string> => {
    if ('deckId' in ref) return mustExist(ref.deckId)
    let parentId = ref.parentId === undefined ? undefined : mustExist(ref.parentId)
    for (const name of splitPath(ref.newDeckName)) {
      let id = byParentAndName.get(key(name, parentId))
      if (id === undefined) {
        id = await createDeckRow(d, name, parentId, now)
        byParentAndName.set(key(name, parentId), id)
        ids.add(id)
      }
      parentId = id
    }
    if (parentId === undefined) throw new Error('Tên tập mới đang trống.')
    return parentId
  }
}

const splitReadings = (s: string) =>
  s
    .split('、')
    .map((r) => r.trim())
    .filter((r) => r !== '')
const undotted = (r: string) => r.replace(/\./g, '')

/** Reading fields of a readings block from the item's readings (TK §6.2). */
function readingsFields(item: ImportItem): Pick<NoteInput, 'reading' | 'readingDotted' | 'meaning'> {
  const dotted = splitReadings(item.readingDotted ?? item.reading).join('、')
  const fields: Pick<NoteInput, 'reading' | 'readingDotted' | 'meaning'> = {
    reading: undotted(dotted),
    meaning: READINGS_MEANING_PREFIX + dotted,
  }
  if (dotted.includes('.')) fields.readingDotted = dotted
  return fields
}

/** Optional fields, copied only when the item has a value for them. */
function optionalFields(item: ImportItem): Partial<NoteInput> {
  const out: Partial<NoteInput> = {}
  if (item.hanviet !== undefined) out.hanviet = item.hanviet
  if (item.pos !== undefined) out.pos = item.pos
  if (item.jlpt !== undefined) out.jlpt = item.jlpt
  if (item.mnemonic !== undefined) out.mnemonic = item.mnemonic
  if (item.tags.length > 0) out.tags = [...item.tags]
  if (item.examples.length > 0) out.examples = item.examples.map((e) => ({ ...e }))
  return out
}

function newNoteInput(item: ImportItem): NoteInput {
  const input: NoteInput = {
    word: item.word,
    reading: item.reading,
    meaning: item.meaning,
    tags: [],
    examples: [],
    kind: item.kind,
    ...optionalFields(item),
  }
  if (item.readingDotted !== undefined) input.readingDotted = item.readingDotted
  if (item.kind === 'kanjiReadings') Object.assign(input, readingsFields(item))
  return input
}

/**
 * Update patch: only fields the item has a value for; cards and their progress are never touched.
 * A readings block replaces the readings list (TK §8.5), so a reimport can drop a wrong reading.
 */
function updatePatch(item: ImportItem, current: Note): Partial<NoteInput> {
  const patch = optionalFields(item)
  if (item.kind === 'kanjiReadings') {
    const fields: Partial<NoteInput> = readingsFields(item)
    // A new list without dots must clear the old readingDotted, which would otherwise win over `reading`.
    if (fields.readingDotted === undefined && current.readingDotted !== undefined) fields.readingDotted = undefined
    return { ...patch, ...fields }
  }
  if (item.reading !== '') patch.reading = item.reading
  if (item.readingDotted !== undefined) patch.readingDotted = item.readingDotted
  if (item.meaning !== '') patch.meaning = item.meaning
  return patch
}

export async function applyImportPlan(
  d: KotobaDB,
  plan: ImportPlan,
  now = Date.now(),
): Promise<{ created: number; updated: number; moved: number; deckIds: string[] }> {
  // addNote/updateNote/moveNotes open transactions on subsets of these tables (meta for settings),
  // so Dexie runs them inside this one.
  return d.transaction('rw', [d.decks, d.notes, d.cards, d.kanjiNotes, d.meta], async () => {
    const resolveDeck = await deckResolver(d, now)
    const deckIds = new Set<string>()
    const deckOf = async (ref: DeckRef) => {
      const id = await resolveDeck(ref)
      deckIds.add(id)
      return id
    }
    const existing = async (id: string | undefined) => {
      const note = id === undefined ? undefined : await d.notes.get(id)
      if (!note) throw new Error('Không tìm thấy từ cần cập nhật, chưa ghi gì cả.')
      return note
    }

    for (const { name, parentId } of plan.newDecks) {
      await deckOf(parentId === undefined ? { newDeckName: name } : { newDeckName: name, parentId })
    }
    for (const w of plan.create) await addNote(d, await deckOf(w.deckRef), newNoteInput(w.item), now)
    for (const w of plan.update) {
      await deckOf(w.deckRef)
      const note = await existing(w.existingNoteId)
      await updateNote(d, note.id, updatePatch(w.item, note), now)
    }
    for (const w of plan.move) {
      const deckId = await deckOf(w.deckRef)
      const note = await existing(w.existingNoteId)
      await updateNote(d, note.id, updatePatch(w.item, note), now)
      await moveNotes(d, [note.id], deckId)
    }
    return { created: plan.create.length, updated: plan.update.length, moved: plan.move.length, deckIds: [...deckIds] }
  })
}

/**
 * The database part of `planImport`'s context, read in one snapshot: decks, notes, and which notes are
 * readings blocks (those with a `kanjiReadings` card).
 */
export async function loadPlanContext(
  d: KotobaDB,
): Promise<Pick<PlanContext, 'decks' | 'notes'> & { readingsBlockNoteIds: Set<string> }> {
  return d.transaction('r', d.decks, d.notes, d.cards, async () => {
    const decks = await d.decks.toArray()
    const notes = await d.notes.toArray()
    const blockCards = await d.cards.where('kind').equals('kanjiReadings').toArray()
    return { decks, notes, readingsBlockNoteIds: new Set(blockCards.map((c) => c.noteId)) }
  })
}

/** Imports the bundled 15 N5 words into the deck "Mẫu N5" (created if missing); returns its id. */
export async function importSampleN5(d: KotobaDB, now = Date.now()): Promise<string> {
  const ctx = await loadPlanContext(d)
  const existing = findDeckByPath(ctx.decks, SAMPLE_N5_DECK)
  const plan = planImport(normalizeJson(sampleN5).items, {
    ...ctx,
    target: existing ? { deckId: existing.id } : { newDeck: { name: SAMPLE_N5_DECK } },
    sameDeck: 'update',
    otherDeck: 'keep',
  })
  const { deckIds } = await applyImportPlan(d, plan, now)
  const deckId = existing?.id ?? deckIds[0]
  if (deckId === undefined) throw new Error('Không tạo được tập "Mẫu N5".')
  return deckId
}
