import Dexie from 'dexie'
import type { KotobaDB } from './db'
import { createDeck } from './decks'
import { addNote, updateNote } from './notes'
import type { ExistingNote, PlanRow } from '../lib/flashImport/plan'
import { planImport } from '../lib/flashImport/plan'
import { splitCards } from '../lib/flashImport/split'
import { exportTsv } from '../lib/flashImport/tsv'
import { deckTreeIds } from '../lib/decks'

/** Front/back import (spec §5.4): writes a planned batch, the bundled N5 set, and the deck export. */

const SAMPLE_N5_DECK = 'Mẫu N5'

/** The notes of a deck as the planner compares them (the `[deckId+front]` index serves the lookup). */
export function loadDeckNotes(d: KotobaDB, deckId: string): Promise<ExistingNote[]> {
  return d.notes
    .where('[deckId+front]')
    .between([deckId, Dexie.minKey], [deckId, Dexie.maxKey], true, true)
    .toArray()
    .then((notes) => notes.map(({ id, deckId, front, back }) => ({ id, deckId, front, back })))
}

/**
 * Writes the rows of `planImport` in one transaction: `new` rows become notes (one millisecond apart, so
 * they are introduced in file order), `update` rows replace the back of their note and keep its progress,
 * `duplicate` and `missing` rows are skipped. Any failure leaves the database untouched.
 */
export async function applyImport(
  d: KotobaDB,
  deckId: string,
  rows: PlanRow[],
  now = Date.now(),
): Promise<{ added: number; updated: number }> {
  // addNote opens transactions on notes, cards and meta (settings); Dexie runs them inside this one.
  return d.transaction('rw', [d.decks, d.notes, d.cards, d.meta], async () => {
    if (!(await d.decks.get(deckId))) throw new Error('Không tìm thấy tập để nhập vào, chưa ghi gì cả.')
    let added = 0
    let updated = 0
    for (const row of rows) {
      if (row.status === 'new') {
        await addNote(d, deckId, { front: row.front, back: row.back }, now + added)
        added++
      } else if (row.status === 'update') {
        const note = row.noteId === undefined ? undefined : await d.notes.get(row.noteId)
        if (!note || note.deckId !== deckId) throw new Error('Không tìm thấy thẻ cần cập nhật, chưa ghi gì cả.')
        await updateNote(d, note.id, { back: row.back }, now)
        updated++
      }
    }
    return { added, updated }
  })
}

/**
 * Creates a deck named `name` (at the root) and imports the rows into it, all in one transaction. The rows
 * should be planned against no existing notes, so every complete row is new.
 */
export async function importIntoNewDeck(
  d: KotobaDB,
  name: string,
  rows: PlanRow[],
  now = Date.now(),
): Promise<{ deckId: string; added: number; updated: number }> {
  return d.transaction('rw', [d.decks, d.notes, d.cards, d.meta], async () => {
    const deck = await createDeck(d, { name }, now)
    return { deckId: deck.id, ...(await applyImport(d, deck.id, rows, now)) }
  })
}

/** The bundled N5 set (`front<TAB>back` lines), loaded on demand so it stays out of the first download. */
export async function loadSampleN5Text(): Promise<string> {
  return (await import('../data/n5.tsv?raw')).default
}

/**
 * Adds the bundled N5 words missing from the root deck "Mẫu N5" (created if missing); returns its id.
 * Words already there are left as they are, even when their back differs (e.g. converted from phase 1).
 */
export async function importSampleN5(d: KotobaDB, now = Date.now()): Promise<string> {
  const cards = splitCards(await loadSampleN5Text(), { face: 'tab', card: 'newline', swap: false })
  return d.transaction('rw', [d.decks, d.notes, d.cards, d.meta], async () => {
    const existing = (await d.decks.where('name').equals(SAMPLE_N5_DECK).toArray()).find((x) => x.parentId === undefined)
    const deckId = existing?.id ?? (await createDeck(d, { name: SAMPLE_N5_DECK }, now)).id
    const rows = planImport(cards, await loadDeckNotes(d, deckId), deckId)
    await applyImport(d, deckId, rows.filter((r) => r.status === 'new'), now)
    return deckId
  })
}

/** The cards Kho từ shows for the deck (its tree), oldest first, as a `.tsv` that imports back unchanged. */
export async function exportDeckTsv(d: KotobaDB, deckId: string): Promise<string> {
  return d.transaction('r', d.decks, d.notes, async () => {
    const tree = deckTreeIds(await d.decks.toArray(), deckId)
    const notes = await d.notes.where('deckId').anyOf([...tree]).toArray()
    return exportTsv(notes.sort((a, b) => a.createdAt - b.createdAt))
  })
}
