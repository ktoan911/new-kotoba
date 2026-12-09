import { describe, expect, it } from 'vitest'
import { createDb, type KotobaDB } from './db'
import { createDeck, deleteDeck, listDecksWithCounts, mergeDecks, updateDeck } from './decks'
import { addNote, type NoteInput } from './notes'
import { getSettings, saveSettings } from './settings'
import { grade } from './study'
import type { Card } from './types'
import { newId } from '../lib/ids'

const fresh = () => createDb(`t-${newId()}`)
const NOW = new Date('2026-12-10T10:00:00+07:00').getTime()
const HOUR = 3_600_000

const word = (w: string): NoteInput => ({ word: w, reading: w, meaning: `nghĩa ${w}`, tags: [], examples: [] })

const kanjiBlock: NoteInput = {
  word: '抱',
  reading: 'かかえる、だく',
  readingDotted: 'かか.える、だ.く',
  meaning: 'Cách đọc: かか.える、だ.く',
  tags: [],
  examples: [],
  kind: 'kanjiReadings',
}

/** N3 › Bài 5 › Phần A, N3 › Bài 6 and N4, with two words in Bài 5, one in Phần A, one in Bài 6, one in N4. */
async function seed(d: KotobaDB) {
  const n3 = await createDeck(d, { name: 'N3' }, NOW)
  const bai5 = await createDeck(d, { name: 'Bài 5', parentId: n3.id }, NOW)
  const phanA = await createDeck(d, { name: 'Phần A', parentId: bai5.id }, NOW)
  const bai6 = await createDeck(d, { name: 'Bài 6', parentId: n3.id }, NOW)
  const n4 = await createDeck(d, { name: 'N4' }, NOW)
  const notes = {
    a: await addNote(d, bai5.id, word('あさ'), NOW),
    b: await addNote(d, bai5.id, word('いぬ'), NOW),
    c: await addNote(d, phanA.id, kanjiBlock, NOW),
    e: await addNote(d, bai6.id, word('えき'), NOW),
    f: await addNote(d, n4.id, word('かお'), NOW),
  }
  return { n3, bai5, phanA, bai6, n4, notes }
}

const cardsOf = (d: KotobaDB, noteId: string) => d.cards.where('noteId').equals(noteId).toArray()

/** Grades every card of the note once, so it has progress and review logs. */
async function study(d: KotobaDB, noteId: string) {
  for (const c of await cardsOf(d, noteId)) await grade(d, c.id, 3, { now: NOW, durationMs: 1000 })
}

/** Makes a card a review card due now. */
const dueNow = (c: Card) => {
  c.fsrs.state = 2
  c.fsrs.due = NOW
}

describe('createDeck', () => {
  it('creates a deck with the given fields, trimmed name, not archived', async () => {
    const d = fresh()
    const n3 = await createDeck(d, { name: '  N3 ', description: 'Ôn thi', color: '#1d2f57', newPerDay: 5 }, NOW)
    expect(n3).toMatchObject({ name: 'N3', description: 'Ôn thi', color: '#1d2f57', newPerDay: 5 })
    expect(n3).toMatchObject({ archived: false, createdAt: NOW })
    const child = await createDeck(d, { name: 'Bài 5', parentId: n3.id })
    expect(await d.decks.get(child.id)).toEqual(child)
    expect(child.parentId).toBe(n3.id)
    d.close()
  })

  it('rejects an empty name, a name with › and a missing parent', async () => {
    const d = fresh()
    await expect(createDeck(d, { name: '  ' })).rejects.toThrow('Tên tập đang trống.')
    await expect(createDeck(d, { name: 'N3 › Bài 5' })).rejects.toThrow('Tên tập không được chứa dấu ›.')
    await expect(createDeck(d, { name: 'Bài 5', parentId: 'không-có' })).rejects.toThrow('Không tìm thấy tập cha.')
    expect(await d.decks.count()).toBe(0)
    d.close()
  })
})

describe('updateDeck', () => {
  it('renames, describes and moves a deck to the root', async () => {
    const d = fresh()
    const { bai5 } = await seed(d)
    await updateDeck(d, bai5.id, { name: 'Bài 5 mới', description: 'Từ bài 5', parentId: undefined })
    const got = await d.decks.get(bai5.id)
    expect(got).toMatchObject({ name: 'Bài 5 mới', description: 'Từ bài 5', createdAt: NOW })
    expect(got).not.toHaveProperty('parentId')
    d.close()
  })

  it('refuses to make a deck its own parent or a child of its descendant', async () => {
    const d = fresh()
    const { n3, phanA } = await seed(d)
    await expect(updateDeck(d, n3.id, { parentId: n3.id })).rejects.toThrow('Không thể đặt tập con làm tập cha')
    await expect(updateDeck(d, n3.id, { parentId: phanA.id })).rejects.toThrow('Không thể đặt tập con làm tập cha')
    expect((await d.decks.get(n3.id))!.parentId).toBeUndefined()
    d.close()
  })
})

describe('deleteDeck', () => {
  it('move: every note of Bài 5 and its subtree goes to N4 with cards and logs unchanged', async () => {
    const d = fresh()
    const { n3, bai5, phanA, n4, notes } = await seed(d)
    await study(d, notes.a.id)
    await study(d, notes.c.id)
    const movedIds = [notes.a.id, notes.b.id, notes.c.id]
    const cardsBefore = (await Promise.all(movedIds.map((id) => cardsOf(d, id)))).flat()
    const logsBefore = await d.reviewLogs.toArray()
    expect(logsBefore.length).toBeGreaterThan(0)
    const noteCount = await d.notes.count()
    await saveSettings(d, { selectedDeckIds: [bai5.id, n4.id] })

    await deleteDeck(d, bai5.id, { mode: 'move', targetId: n4.id })

    expect(await d.notes.count()).toBe(noteCount)
    for (const id of movedIds) expect((await d.notes.get(id))!.deckId).toBe(n4.id)
    const cardsAfter = await d.cards.bulkGet(cardsBefore.map((c) => c.id))
    expect(cardsAfter).toEqual(cardsBefore)
    expect(await d.reviewLogs.toArray()).toEqual(logsBefore)
    expect(await d.decks.get(bai5.id)).toBeUndefined()
    expect(await d.decks.get(phanA.id)).toBeUndefined()
    expect(await d.decks.get(n3.id)).toBeDefined()
    expect((await getSettings(d)).selectedDeckIds).toEqual([n4.id])
    d.close()
  })

  it('move: refuses a target inside the deleted subtree and writes nothing', async () => {
    const d = fresh()
    const { bai5, phanA } = await seed(d)
    await expect(deleteDeck(d, bai5.id, { mode: 'move', targetId: phanA.id })).rejects.toThrow(
      'Không thể chuyển từ vào tập đang bị xóa.',
    )
    await expect(deleteDeck(d, bai5.id, { mode: 'move', targetId: 'không-có' })).rejects.toThrow(
      'Không tìm thấy tập để chuyển từ sang.',
    )
    expect(await d.decks.count()).toBe(5)
    d.close()
  })

  it('delete: removes the notes, cards and logs of the whole subtree, archived decks included', async () => {
    const d = fresh()
    const { n3, phanA, bai6, n4, notes } = await seed(d)
    await d.decks.update(phanA.id, { archived: true })
    await study(d, notes.a.id)
    await study(d, notes.c.id)
    await study(d, notes.f.id)
    const keptCards = await cardsOf(d, notes.f.id)
    await saveSettings(d, { selectedDeckIds: [phanA.id, bai6.id] })

    await deleteDeck(d, n3.id, { mode: 'delete' })

    expect(await d.decks.toCollection().primaryKeys()).toEqual([n4.id])
    expect((await d.notes.toArray()).map((n) => n.id)).toEqual([notes.f.id])
    expect(await d.cards.toArray()).toEqual(keptCards)
    const logs = await d.reviewLogs.toArray()
    expect(logs.length).toBeGreaterThan(0)
    expect(logs.every((l) => keptCards.some((c) => c.id === l.cardId))).toBe(true)
    expect(await d.kanjiNotes.get('抱')).toBeDefined()
    expect((await getSettings(d)).selectedDeckIds).toEqual([])
    d.close()
  })
})

describe('mergeDecks', () => {
  it('moves notes and child decks into the target, then removes the source', async () => {
    const d = fresh()
    const { bai5, phanA, bai6, n4, notes } = await seed(d)
    await study(d, notes.a.id)
    const cardsBefore = await cardsOf(d, notes.a.id)
    await saveSettings(d, { selectedDeckIds: [bai5.id, bai6.id] })

    await mergeDecks(d, bai5.id, n4.id)

    expect(await d.decks.get(bai5.id)).toBeUndefined()
    expect((await d.notes.get(notes.a.id))!.deckId).toBe(n4.id)
    expect((await d.notes.get(notes.b.id))!.deckId).toBe(n4.id)
    expect((await d.notes.get(notes.c.id))!.deckId).toBe(phanA.id)
    expect((await d.decks.get(phanA.id))!.parentId).toBe(n4.id)
    expect(await cardsOf(d, notes.a.id)).toEqual(cardsBefore)
    expect(await d.notes.where('deckId').equals(n4.id).count()).toBe(3)
    expect((await getSettings(d)).selectedDeckIds).toEqual([bai6.id])
    d.close()
  })

  it('refuses to merge a deck into itself', async () => {
    const d = fresh()
    const { bai5 } = await seed(d)
    await expect(mergeDecks(d, bai5.id, bai5.id)).rejects.toThrow('Không thể gộp một tập vào chính nó.')
    expect(await d.decks.get(bai5.id)).toBeDefined()
    d.close()
  })

  it('merges Bài 5 into its child Phần A: Phần A takes its place and gets its notes and other children', async () => {
    const d = fresh()
    const { n3, bai5, phanA, bai6, notes } = await seed(d)
    const phanB = await createDeck(d, { name: 'Phần B', parentId: bai5.id }, NOW)
    await study(d, notes.a.id)
    const cardsBefore = await cardsOf(d, notes.a.id)
    await saveSettings(d, { selectedDeckIds: [bai5.id] })

    await mergeDecks(d, bai5.id, phanA.id)

    expect(await d.decks.get(bai5.id)).toBeUndefined()
    expect((await d.decks.get(phanA.id))!.parentId).toBe(n3.id)
    expect((await d.decks.get(phanB.id))!.parentId).toBe(phanA.id)
    expect((await d.decks.get(bai6.id))!.parentId).toBe(n3.id)
    for (const n of [notes.a, notes.b, notes.c]) expect((await d.notes.get(n.id))!.deckId).toBe(phanA.id)
    expect(await cardsOf(d, notes.a.id)).toEqual(cardsBefore)
    expect(await d.notes.count()).toBe(5)
    expect((await getSettings(d)).selectedDeckIds).toEqual([])
    const paths = (await listDecksWithCounts(d, NOW)).map((x) => x.path).sort()
    expect(paths).toEqual(['N3', 'N3 › Bài 6', 'N3 › Phần A', 'N3 › Phần A › Phần B', 'N4'])
    d.close()
  })

  it('merging a root deck into its child makes the child a root', async () => {
    const d = fresh()
    const { n3, bai5, bai6, notes } = await seed(d)

    await mergeDecks(d, n3.id, bai5.id)

    expect(await d.decks.get(n3.id)).toBeUndefined()
    expect(await d.decks.get(bai5.id)).not.toHaveProperty('parentId')
    expect((await d.decks.get(bai6.id))!.parentId).toBe(bai5.id)
    expect((await d.notes.get(notes.e.id))!.deckId).toBe(bai6.id)
    d.close()
  })
})

describe('listDecksWithCounts', () => {
  it('gives each deck its path and the note count of its subtree', async () => {
    const d = fresh()
    const { n3, bai5, phanA, bai6, n4 } = await seed(d)
    const list = await listDecksWithCounts(d, NOW)
    const byId = new Map(list.map((x) => [x.id, x]))
    expect(list).toHaveLength(5)
    expect(byId.get(n3.id)).toMatchObject({ name: 'N3', path: 'N3', noteCount: 4 })
    expect(byId.get(bai5.id)).toMatchObject({ path: 'N3 › Bài 5', noteCount: 3 })
    expect(byId.get(phanA.id)).toMatchObject({ path: 'N3 › Bài 5 › Phần A', noteCount: 1 })
    expect(byId.get(bai6.id)).toMatchObject({ path: 'N3 › Bài 6', noteCount: 1 })
    expect(byId.get(n4.id)).toMatchObject({ path: 'N4', noteCount: 1 })
    d.close()
  })

  it('counts review and learning cards due before the next day start, not new, suspended or buried ones', async () => {
    const d = fresh()
    const { n3, bai5, bai6, n4, notes } = await seed(d)
    const set = async (noteId: string, change: (c: Card) => void) => {
      await d.cards.where('noteId').equals(noteId).modify(change)
    }
    // Bài 5: あさ review due tonight (2 cards), いぬ learning due in 1 hour (2 cards).
    await set(notes.a.id, (c) => Object.assign(c.fsrs, { state: 2, due: NOW + 10 * HOUR }))
    await set(notes.b.id, (c) => Object.assign(c.fsrs, { state: 1, due: NOW + HOUR }))
    // Phần A: block card stays New, due now — not counted.
    // Bài 6: review due, but suspended / buried.
    const [e1, e2] = await cardsOf(d, notes.e.id)
    await d.cards.update(e1!.id, { fsrs: { ...e1!.fsrs, state: 2, due: NOW - HOUR }, suspended: true })
    await d.cards.update(e2!.id, { fsrs: { ...e2!.fsrs, state: 2, due: NOW - HOUR }, buriedUntil: NOW + HOUR })
    // N4: one review due after the next day start (04:00 on 11/12), one whose bury already ended.
    const [f1, f2] = await cardsOf(d, notes.f.id)
    await d.cards.update(f1!.id, { fsrs: { ...f1!.fsrs, state: 2, due: NOW + 18 * HOUR + 1 } })
    await d.cards.update(f2!.id, { fsrs: { ...f2!.fsrs, state: 3, due: NOW - HOUR }, buriedUntil: NOW - 1 })

    const byId = new Map((await listDecksWithCounts(d, NOW)).map((x) => [x.id, x]))
    expect(byId.get(bai5.id)!.dueCount).toBe(4)
    expect(byId.get(bai6.id)!.dueCount).toBe(0)
    expect(byId.get(n4.id)!.dueCount).toBe(1)
    expect(byId.get(n3.id)!.dueCount).toBe(4)
    d.close()
  })

  it('leaves archived children out of a parent, like "Học"; an archived deck counts its own subtree', async () => {
    const d = fresh()
    const { n3, bai5, phanA, bai6, notes } = await seed(d)
    const phanA1 = await createDeck(d, { name: 'Phần A1', parentId: phanA.id }, NOW)
    await addNote(d, phanA1.id, word('きた'), NOW)
    await d.decks.update(phanA.id, { archived: true })
    for (const n of [notes.a, notes.c]) {
      await d.cards.where('noteId').equals(n.id).modify(dueNow)
    }

    const byId = new Map((await listDecksWithCounts(d, NOW)).map((x) => [x.id, x]))
    expect(byId.get(n3.id)).toMatchObject({ noteCount: 3, dueCount: 2 })
    expect(byId.get(bai5.id)).toMatchObject({ noteCount: 2, dueCount: 2 })
    expect(byId.get(bai6.id)).toMatchObject({ noteCount: 1, dueCount: 0 })
    expect(byId.get(phanA.id)).toMatchObject({ noteCount: 2, dueCount: 1 })
    expect(byId.get(phanA1.id)).toMatchObject({ noteCount: 1, dueCount: 0 })
    d.close()
  })

  it('does not count cards of a disabled kind; kanjiReadings cards always count', async () => {
    const d = fresh()
    const { bai5, phanA, notes } = await seed(d)
    for (const n of [notes.a, notes.c]) {
      await d.cards.where('noteId').equals(n.id).modify(dueNow)
    }
    await saveSettings(d, { enabledKinds: ['recognize'] })

    const byId = new Map((await listDecksWithCounts(d, NOW)).map((x) => [x.id, x]))
    expect(byId.get(bai5.id)!.dueCount).toBe(2)
    expect(byId.get(phanA.id)!.dueCount).toBe(1)
    d.close()
  })
})
