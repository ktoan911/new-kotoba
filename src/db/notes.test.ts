import { describe, expect, it } from 'vitest'
import { createDb } from './db'
import {
  addNote,
  addTags,
  deleteNotes,
  getNoteDetail,
  moveNotes,
  removeTags,
  resetProgress,
  restoreSnapshot,
  setSuspended,
  updateNote,
  type NoteInput,
} from './notes'
import { grade } from './study'
import { newId } from '../lib/ids'

const fresh = () => createDb(`t-${newId()}`)
const NOW = new Date('2026-12-10T10:00:00+07:00').getTime()

const word = (w: string, over: Partial<NoteInput> = {}): NoteInput => ({ front: w, back: `nghĩa ${w}`, ...over })

const byId = <T extends { id: string }>(xs: T[]) => [...xs].sort((a, b) => (a.id < b.id ? -1 : 1))

describe('addNote', () => {
  it('stores front, back and tags, and creates exactly one New card', async () => {
    const d = fresh()
    const n = await addNote(d, 'deck1', word('勉強', { back: 'べんきょう\nhọc tập', tags: ['N5'] }), NOW)
    expect(n).toEqual({
      id: n.id,
      deckId: 'deck1',
      front: '勉強',
      back: 'べんきょう\nhọc tập',
      tags: ['N5'],
      createdAt: NOW,
      updatedAt: NOW,
    })
    expect(await d.notes.get(n.id)).toEqual(n)
    const cards = await d.cards.where('noteId').equals(n.id).toArray()
    expect(cards).toHaveLength(1)
    expect(cards[0]).toMatchObject({ noteId: n.id, suspended: false, fsrs: { state: 0, reps: 0, due: NOW } })
    expect(cards[0]).not.toHaveProperty('kind')
    d.close()
  })

  it('defaults tags to an empty list', async () => {
    const d = fresh()
    const n = await addNote(d, 'deck1', { front: 'a', back: 'b' }, NOW)
    expect(n.tags).toEqual([])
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
    await grade(d, cardA.id, 3, { now: NOW, durationMs: 1200 })
    const before = {
      notes: byId(await d.notes.toArray()),
      cards: byId(await d.cards.toArray()),
      logs: byId(await d.reviewLogs.toArray()),
    }

    const snap = await deleteNotes(d, [a.id, b.id])
    expect((await d.notes.toArray()).map((n) => n.id)).toEqual([keep.id])
    expect(await d.cards.count()).toBe(1)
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
    expect(await suspendedOf(a.id)).toEqual([true])
    expect(await suspendedOf(b.id)).toEqual([false])
    await setSuspended(d, [a.id], false)
    expect(await suspendedOf(a.id)).toEqual([false])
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

  it('updateNote patches front, back, tags and deck, bumps updatedAt and keeps the card', async () => {
    const d = fresh()
    const n = await addNote(d, 'deck1', word('一'), NOW)
    const [card] = await d.cards.where('noteId').equals(n.id).toArray()
    await grade(d, card.id, 3, { now: NOW, durationMs: 1000 })
    const graded = await d.cards.get(card.id)
    await updateNote(d, n.id, { back: 'một' }, NOW + 5000)
    expect(await d.notes.get(n.id)).toEqual({ ...n, back: 'một', updatedAt: NOW + 5000 })
    await updateNote(d, n.id, { front: '壱', tags: ['x'], deckId: 'deck2' }, NOW + 6000)
    expect(await d.notes.get(n.id)).toMatchObject({ front: '壱', back: 'một', tags: ['x'], deckId: 'deck2', createdAt: NOW })
    expect(await d.cards.get(card.id)).toEqual(graded)
    await expect(updateNote(d, 'khong-co', { back: 'x' })).rejects.toThrow('Không tìm thấy từ cần sửa.')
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
    expect(detail.cards.map((c) => c.noteId)).toEqual([n.id])
    expect(detail.logs.map((l) => l.cardId)).toEqual([card.id])
    d.close()
  })
})
