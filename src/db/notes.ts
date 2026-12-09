import type { KotobaDB } from './db'
import { getSettings } from './settings'
import type { Card, CardKind, Note, ReviewLog, Settings } from './types'
import { newId } from '../lib/ids'
import { createScheduler } from '../lib/srs/fsrs'

/** Notes and their cards (TK §6.2). */

export type NoteInput = Omit<Note, 'id' | 'deckId' | 'createdAt' | 'updatedAt'> & {
  kind?: 'word' | 'kanjiReadings'
}

export interface NotesSnapshot {
  notes: Note[]
  cards: Card[]
  logs: ReviewLog[]
}

const WORD_KINDS: readonly CardKind[] = ['recognize', 'recall']

const wordKinds = (s: Settings) => WORD_KINDS.filter((k) => s.enabledKinds.includes(k))

/** Returns a factory for New cards scheduled at `now`. */
function cardMaker(s: Settings, now: number) {
  const fsrs = createScheduler(s).newCard(now)
  return (noteId: string, kind: CardKind): Card => ({
    id: newId(),
    noteId,
    kind,
    fsrs: { ...fsrs },
    suspended: false,
  })
}

/** Note fields of an input: `kind` only decides which cards to create and is never stored. */
function stripKind<T extends { kind?: NoteInput['kind'] }>(input: T): Omit<T, 'kind'> {
  const fields = { ...input }
  delete fields.kind
  return fields
}

/** Writes `KanjiNote.readings` for a readings-block note, keeping the kanji's other fields. */
async function upsertKanjiReadings(d: KotobaDB, note: Note): Promise<void> {
  const readings = (note.readingDotted ?? note.reading)
    .split('、')
    .map((r) => r.trim())
    .filter((r) => r !== '')
  const existing = await d.kanjiNotes.get(note.word)
  await d.kanjiNotes.put({ ...existing, char: note.word, readings })
}

const cardsOf = (d: KotobaDB, noteIds: string[]) => d.cards.where('noteId').anyOf(noteIds)

export async function addNote(d: KotobaDB, deckId: string, input: NoteInput, now = Date.now()): Promise<Note> {
  const s = await getSettings(d)
  const note: Note = { ...stripKind(input), id: newId(), deckId, createdAt: now, updatedAt: now }
  const kinds: CardKind[] = input.kind === 'kanjiReadings' ? ['kanjiReadings'] : wordKinds(s)
  await d.transaction('rw', d.notes, d.cards, d.kanjiNotes, async () => {
    await d.notes.add(note)
    const make = cardMaker(s, now)
    await d.cards.bulkAdd(kinds.map((k) => make(note.id, k)))
    if (input.kind === 'kanjiReadings') await upsertKanjiReadings(d, note)
  })
  return note
}

export async function updateNote(
  d: KotobaDB,
  id: string,
  patch: Partial<NoteInput>,
  now = Date.now(),
): Promise<Note> {
  return d.transaction('rw', d.notes, d.cards, d.kanjiNotes, async () => {
    const current = await d.notes.get(id)
    if (!current) throw new Error('Không tìm thấy từ cần sửa.')
    const note: Note = { ...current, ...stripKind(patch), id, updatedAt: now }
    await d.notes.put(note)
    const isReadingsBlock = (await cardsOf(d, [id]).filter((c) => c.kind === 'kanjiReadings').count()) > 0
    if (isReadingsBlock) await upsertKanjiReadings(d, note)
    return note
  })
}

/** Creates the word cards missing for the enabled kinds; readings-block notes are left alone. */
export async function ensureCardsForEnabledKinds(d: KotobaDB, now = Date.now()): Promise<number> {
  const s = await getSettings(d)
  const kinds = wordKinds(s)
  const make = cardMaker(s, now)
  return d.transaction('rw', d.notes, d.cards, async () => {
    const kindsByNote = new Map<string, Set<CardKind>>()
    await d.cards.each((c) => {
      const set = kindsByNote.get(c.noteId)
      if (set) set.add(c.kind)
      else kindsByNote.set(c.noteId, new Set([c.kind]))
    })
    const created: Card[] = []
    for (const noteId of await d.notes.toCollection().primaryKeys()) {
      const have = kindsByNote.get(noteId) ?? new Set<CardKind>()
      if (have.has('kanjiReadings')) continue
      for (const k of kinds) if (!have.has(k)) created.push(make(noteId, k))
    }
    await d.cards.bulkAdd(created)
    return created.length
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
