import { describe, expect, it } from 'vitest'
import { createDb } from './db'
import {
  addNote,
  addTags,
  deleteNotes,
  ensureCardsForEnabledKinds,
  getNoteDetail,
  moveNotes,
  removeTags,
  resetProgress,
  restoreSnapshot,
  setSuspended,
  updateNote,
  type NoteInput,
} from './notes'
import { saveSettings } from './settings'
import { grade } from './study'
import { newId } from '../lib/ids'

const fresh = () => createDb(`t-${newId()}`)
const NOW = new Date('2026-12-10T10:00:00+07:00').getTime()

const word = (w: string, over: Partial<NoteInput> = {}): NoteInput => ({
  word: w,
  reading: w,
  meaning: `nghĩa ${w}`,
  tags: [],
  examples: [],
  ...over,
})

const kanjiBlock: NoteInput = {
  word: '抱',
  reading: 'かかえる、だく',
  readingDotted: 'かか.える、だ.く',
  meaning: 'Cách đọc: かか.える、だ.く',
  tags: [],
  examples: [],
  kind: 'kanjiReadings',
}

const byId = <T extends { id: string }>(xs: T[]) => [...xs].sort((a, b) => (a.id < b.id ? -1 : 1))

describe('addNote', () => {
  it('creates a recognize and a recall card in state 0 for a word', async () => {
    const d = fresh()
    const n = await addNote(d, 'deck1', word('勉強'), NOW)
    expect(n).toMatchObject({ deckId: 'deck1', word: '勉強', createdAt: NOW, updatedAt: NOW })
    expect('kind' in n).toBe(false)
    expect(await d.notes.get(n.id)).toEqual(n)
    const cards = await d.cards.where('noteId').equals(n.id).toArray()
    expect(cards.map((c) => c.kind).sort()).toEqual(['recall', 'recognize'])
    for (const c of cards) {
      expect(c.fsrs.state).toBe(0)
      expect(c.suspended).toBe(false)
    }
    d.close()
  })

  it('creates one kanjiReadings card and writes KanjiNote.readings for a readings block', async () => {
    const d = fresh()
    const n = await addNote(d, 'deck1', kanjiBlock, NOW)
    const cards = await d.cards.where('noteId').equals(n.id).toArray()
    expect(cards.map((c) => c.kind)).toEqual(['kanjiReadings'])
    expect((await d.kanjiNotes.get('抱'))?.readings).toEqual(['かか.える', 'だ.く'])
    d.close()
  })

  it('upserts the KanjiNote, keeping its other fields', async () => {
    const d = fresh()
    await d.kanjiNotes.put({ char: '抱', keyword: 'ôm', readings: ['cũ'] })
    await addNote(d, 'deck1', { ...kanjiBlock, readingDotted: undefined, reading: 'ほう、だく' }, NOW)
    expect(await d.kanjiNotes.toArray()).toEqual([{ char: '抱', keyword: 'ôm', readings: ['ほう', 'だく'] }])
    d.close()
  })

  it('only creates kinds enabled in settings', async () => {
    const d = fresh()
    await saveSettings(d, { enabledKinds: ['recall'] })
    const n = await addNote(d, 'deck1', word('本'), NOW)
    const cards = await d.cards.where('noteId').equals(n.id).toArray()
    expect(cards.map((c) => c.kind)).toEqual(['recall'])
    d.close()
  })
})

describe('ensureCardsForEnabledKinds', () => {
  it('creates the missing recall cards after recall is enabled again', async () => {
    const d = fresh()
    await saveSettings(d, { enabledKinds: ['recognize'] })
    const a = await addNote(d, 'deck1', word('一'), NOW)
    const b = await addNote(d, 'deck1', word('二'), NOW)
    await addNote(d, 'deck1', kanjiBlock, NOW)
    await saveSettings(d, { enabledKinds: ['recognize', 'recall'] })
    await addNote(d, 'deck1', word('三'), NOW)
    expect(await d.cards.count()).toBe(5)

    expect(await ensureCardsForEnabledKinds(d)).toBe(2)
    const recall = await d.cards.where('kind').equals('recall').toArray()
    expect(recall).toHaveLength(3)
    expect(recall.map((c) => c.noteId)).toEqual(expect.arrayContaining([a.id, b.id]))
    expect(recall.every((c) => c.fsrs.state === 0)).toBe(true)
    expect(await ensureCardsForEnabledKinds(d)).toBe(0)
    d.close()
  })
})

describe('deleteNotes / restoreSnapshot', () => {
  it('restores notes, cards and logs exactly', async () => {
    const d = fresh()
    const a = await addNote(d, 'deck1', word('一'), NOW)
    const b = await addNote(d, 'deck1', word('二'), NOW)
    const keep = await addNote(d, 'deck1', word('三'), NOW)
    const [cardA] = await d.cards.where('noteId').equals(a.id).toArray()
    await grade(d, cardA.id, 3, { now: NOW, durationMs: 1200, typedAnswer: 'いち' })
    const before = {
      notes: byId(await d.notes.toArray()),
      cards: byId(await d.cards.toArray()),
      logs: byId(await d.reviewLogs.toArray()),
    }

    const snap = await deleteNotes(d, [a.id, b.id])
    expect((await d.notes.toArray()).map((n) => n.id)).toEqual([keep.id])
    expect(await d.cards.count()).toBe(2)
    expect(await d.reviewLogs.count()).toBe(0)

    await restoreSnapshot(d, snap)
    expect(byId(await d.notes.toArray())).toStrictEqual(before.notes)
    expect(byId(await d.cards.toArray())).toStrictEqual(before.cards)
    expect(byId(await d.reviewLogs.toArray())).toStrictEqual(before.logs)
    d.close()
  })
})

describe('bulk operations', () => {
  it('resetProgress puts cards back to state 0 and keeps the logs', async () => {
    const d = fresh()
    const n = await addNote(d, 'deck1', word('一'), NOW)
    const [card] = await d.cards.where('noteId').equals(n.id).toArray()
    await grade(d, card.id, 4, { now: NOW, durationMs: 1000 })
    expect((await d.cards.get(card.id))?.fsrs.state).toBe(2)

    await resetProgress(d, [n.id], NOW + 1000)
    const cards = await d.cards.where('noteId').equals(n.id).toArray()
    for (const c of cards) {
      expect(c.fsrs).toMatchObject({ state: 0, reps: 0, lapses: 0, due: NOW + 1000 })
      expect(c.buriedUntil).toBeUndefined()
    }
    expect(await d.reviewLogs.where('cardId').equals(card.id).count()).toBe(1)
    d.close()
  })

  it('setSuspended flags every card of the notes', async () => {
    const d = fresh()
    const a = await addNote(d, 'deck1', word('一'), NOW)
    const b = await addNote(d, 'deck1', word('二'), NOW)
    await setSuspended(d, [a.id], true)
    const suspendedOf = async (id: string) =>
      (await d.cards.where('noteId').equals(id).toArray()).map((c) => c.suspended)
    expect(await suspendedOf(a.id)).toEqual([true, true])
    expect(await suspendedOf(b.id)).toEqual([false, false])
    await setSuspended(d, [a.id], false)
    expect(await suspendedOf(a.id)).toEqual([false, false])
    d.close()
  })

  it('addTags / removeTags / moveNotes', async () => {
    const d = fresh()
    const a = await addNote(d, 'deck1', word('一', { tags: ['n5'] }), NOW)
    const b = await addNote(d, 'deck1', word('二'), NOW)
    await addTags(d, [a.id, b.id], ['số', 'n5'])
    expect((await d.notes.get(a.id))?.tags).toEqual(['n5', 'số'])
    expect((await d.notes.get(b.id))?.tags).toEqual(['số', 'n5'])
    await removeTags(d, [a.id], ['n5'])
    expect((await d.notes.get(a.id))?.tags).toEqual(['số'])
    await moveNotes(d, [a.id], 'deck2')
    expect((await d.notes.get(a.id))?.deckId).toBe('deck2')
    expect((await d.notes.get(b.id))?.deckId).toBe('deck1')
    d.close()
  })

  it('updateNote patches fields, bumps updatedAt and never stores kind', async () => {
    const d = fresh()
    const n = await addNote(d, 'deck1', word('一'), NOW)
    const updated = await updateNote(d, n.id, { meaning: 'một', kind: 'word' }, NOW + 5000)
    expect(updated).toMatchObject({ id: n.id, meaning: 'một', createdAt: NOW, updatedAt: NOW + 5000 })
    expect('kind' in updated).toBe(false)
    expect(await d.notes.get(n.id)).toEqual(updated)
    d.close()
  })

  it('updateNote keeps KanjiNote.readings in sync for a readings block', async () => {
    const d = fresh()
    const n = await addNote(d, 'deck1', kanjiBlock, NOW)
    await updateNote(d, n.id, { readingDotted: 'ほう、かか.える' })
    expect((await d.kanjiNotes.get('抱'))?.readings).toEqual(['ほう', 'かか.える'])
    d.close()
  })

  it('getNoteDetail returns the note with its cards and logs', async () => {
    const d = fresh()
    const n = await addNote(d, 'deck1', word('一'), NOW)
    await addNote(d, 'deck1', word('二'), NOW)
    const [card] = await d.cards.where('noteId').equals(n.id).toArray()
    await grade(d, card.id, 3, { now: NOW, durationMs: 1000 })
    const detail = await getNoteDetail(d, n.id)
    expect(detail.note).toEqual(n)
    expect(detail.cards.map((c) => c.noteId)).toEqual([n.id, n.id])
    expect(detail.logs.map((l) => l.cardId)).toEqual([card.id])
    d.close()
  })
})
