import type { KotobaDB } from './db'
import { getSettings } from './settings'
import type { Card, Note, ReviewLog } from './types'
import { newId } from '../lib/ids'
import { createScheduler } from '../lib/srs/fsrs'

/** Notes and their cards: one study card per note (spec §5.1). */

export type NoteInput = { front: string; back: string; tags?: string[] }

export interface NotesSnapshot {
  notes: Note[]
  cards: Card[]
  logs: ReviewLog[]
}

const cardsOf = (d: KotobaDB, noteIds: string[]) => d.cards.where('noteId').anyOf(noteIds)

/** Adds a note and its one New card. */
export async function addNote(d: KotobaDB, deckId: string, input: NoteInput, now = Date.now()): Promise<Note> {
  const s = await getSettings(d)
  const note: Note = {
    id: newId(),
    deckId,
    front: input.front,
    back: input.back,
    tags: input.tags ? [...input.tags] : [],
    createdAt: now,
    updatedAt: now,
  }
  const card: Card = { id: newId(), noteId: note.id, fsrs: createScheduler(s).newCard(now), suspended: false }
  await d.transaction('rw', d.notes, d.cards, async () => {
    await d.notes.add(note)
    await d.cards.add(card)
  })
  return note
}

/** Changes a note's faces, tags or deck; its card and progress stay as they are. */
export async function updateNote(
  d: KotobaDB,
  id: string,
  patch: Partial<NoteInput & { deckId: string }>,
  now = Date.now(),
): Promise<void> {
  await d.transaction('rw', d.notes, async () => {
    const current = await d.notes.get(id)
    if (!current) throw new Error('Không tìm thấy từ cần sửa.')
    const next: Note = { ...current, updatedAt: now }
    if (patch.front !== undefined) next.front = patch.front
    if (patch.back !== undefined) next.back = patch.back
    if (patch.tags !== undefined) next.tags = [...patch.tags]
    if (patch.deckId !== undefined) next.deckId = patch.deckId
    await d.notes.put(next)
  })
}

/** Deletes notes with their cards and logs; the snapshot lets `restoreSnapshot` undo it. */
export async function deleteNotes(d: KotobaDB, ids: string[]): Promise<NotesSnapshot> {
  return d.transaction('rw', d.notes, d.cards, d.reviewLogs, async () => {
    const notes = (await d.notes.bulkGet(ids)).filter((n): n is Note => n !== undefined)
    const cards = await cardsOf(d, ids).toArray()
    const logs = await d.reviewLogs.where('cardId').anyOf(cards.map((c) => c.id)).toArray()
    await d.reviewLogs.bulkDelete(logs.map((l) => l.id))
    await d.cards.bulkDelete(cards.map((c) => c.id))
    await d.notes.bulkDelete(notes.map((n) => n.id))
    return { notes, cards, logs }
  })
}

export async function restoreSnapshot(d: KotobaDB, snap: NotesSnapshot): Promise<void> {
  await d.transaction('rw', d.notes, d.cards, d.reviewLogs, async () => {
    await d.notes.bulkPut(snap.notes)
    await d.cards.bulkPut(snap.cards)
    await d.reviewLogs.bulkPut(snap.logs)
  })
}

export async function setSuspended(d: KotobaDB, noteIds: string[], suspended: boolean): Promise<void> {
  await cardsOf(d, noteIds).modify({ suspended })
}

/** Puts every card of the notes back to a fresh New card; review logs are kept. */
export async function resetProgress(d: KotobaDB, noteIds: string[], now = Date.now()): Promise<void> {
  const fsrs = createScheduler(await getSettings(d)).newCard(now)
  await cardsOf(d, noteIds).modify((c) => {
    c.fsrs = { ...fsrs }
    delete c.buriedUntil
  })
}

async function modifyNotes(d: KotobaDB, noteIds: string[], change: (n: Note) => void): Promise<void> {
  const now = Date.now()
  await d.notes
    .where('id')
    .anyOf(noteIds)
    .modify((n) => {
      change(n)
      n.updatedAt = now
    })
}

export async function addTags(d: KotobaDB, noteIds: string[], tags: string[]): Promise<void> {
  await modifyNotes(d, noteIds, (n) => {
    n.tags = [...new Set([...n.tags, ...tags])]
  })
}

export async function removeTags(d: KotobaDB, noteIds: string[], tags: string[]): Promise<void> {
  const drop = new Set(tags)
  await modifyNotes(d, noteIds, (n) => {
    n.tags = n.tags.filter((t) => !drop.has(t))
  })
}

export async function moveNotes(d: KotobaDB, noteIds: string[], deckId: string): Promise<void> {
  await modifyNotes(d, noteIds, (n) => {
    n.deckId = deckId
  })
}

export async function getNoteDetail(
  d: KotobaDB,
  id: string,
): Promise<{ note: Note; cards: Card[]; logs: ReviewLog[] }> {
  return d.transaction('r', d.notes, d.cards, d.reviewLogs, async () => {
    const note = await d.notes.get(id)
    if (!note) throw new Error('Không tìm thấy từ.')
    const cards = await cardsOf(d, [id]).toArray()
    const logs = await d.reviewLogs.where('cardId').anyOf(cards.map((c) => c.id)).sortBy('reviewedAt')
    return { note, cards, logs }
  })
}
