import { beforeEach, describe, expect, it } from 'vitest'
import { createDb, type KotobaDB } from './db'
import { addNote, resetProgress, type NoteInput } from './notes'
import { getMeta, saveSettings } from './settings'
import { addExtraNew, clearUndo, grade, HEAD_NOTES, loadQueue, undo, undoDepth } from './study'
import type { Card, Deck } from './types'
import { nextDayStart } from '../lib/srs/day'
import { newId } from '../lib/ids'

const fresh = () => createDb(`t-${newId()}`)
const t = (s: string) => new Date(s).getTime()
const NOW = t('2026-12-10T10:00:00+07:00')
const SEC = 1000
const DAY = 86_400_000

const word = (w: string): NoteInput => ({ word: w, reading: w, meaning: `nghĩa ${w}`, tags: [], examples: [] })

const deck = (id: string, name: string, parentId?: string): Deck => ({
  id,
  name,
  parentId,
  archived: false,
  createdAt: 0,
})

/** Adds words to `deckId`, one ms apart so `createdAt` fixes their order. */
async function addWords(d: KotobaDB, deckId: string, words: string[], at = NOW) {
  const notes = []
  for (const [i, w] of words.entries()) notes.push(await addNote(d, deckId, word(w), at - DAY + i))
  return notes
}

async function cardOf(d: KotobaDB, noteId: string, kind: Card['kind'] = 'recognize') {
  const c = await d.cards.where('noteId').equals(noteId).filter((x) => x.kind === kind).first()
  if (!c) throw new Error('card not found')
  return c
}

const all = { deckIds: [] as string[], direction: 'mixed' as const }

beforeEach(() => clearUndo())

describe('loadQueue + grade', () => {
  it('again returns in ~1 minute', async () => {
    const d = fresh()
    await d.decks.add(deck('d1', 'Bài 1'))
    const [a, b] = await addWords(d, 'd1', ['あ', 'い'])
    const first = (await loadQueue(d, { ...all, now: NOW })).queue[0]
    expect(first.noteId).toBe(a.id)
    await grade(d, first.id, 1, { now: NOW, durationMs: 1000 })

    const at30 = await loadQueue(d, { ...all, now: NOW + 30 * SEC })
    expect(at30.queue[0].noteId).toBe(b.id)
    expect(at30.queue[0].fsrs.state).toBe(0)

    const at61 = await loadQueue(d, { ...all, now: NOW + 61 * SEC })
    expect(at61.queue[0].id).toBe(first.id)
    expect(at61.notes.get(a.id)).toEqual(a)
    d.close()
  })

  it('easy not again today', async () => {
    const d = fresh()
    await d.decks.add(deck('d1', 'Bài 1'))
    const [a] = await addWords(d, 'd1', ['あ'])
    const card = await cardOf(d, a.id)
    await grade(d, card.id, 4, { now: NOW, durationMs: 1000 })
    const before4 = await loadQueue(d, { ...all, now: t('2026-12-11T03:59:00+07:00') })
    expect(before4.queue.map((c) => c.noteId)).not.toContain(a.id)
    d.close()
  })

  it('siblings buried', async () => {
    const d = fresh()
    await d.decks.add(deck('d1', 'Bài 1'))
    const [a] = await addWords(d, 'd1', ['あ'])
    await grade(d, (await cardOf(d, a.id)).id, 3, { now: NOW, durationMs: 1000 })
    expect((await cardOf(d, a.id, 'recall')).buriedUntil).toBe(nextDayStart(NOW, 4))
    d.close()
  })

  it('does not bury a sibling that is in Learning', async () => {
    const d = fresh()
    await d.decks.add(deck('d1', 'Bài 1'))
    const [a] = await addWords(d, 'd1', ['あ'])
    const recognize = await cardOf(d, a.id)
    const recall = await cardOf(d, a.id, 'recall')
    await d.cards.update(recall.id, { fsrs: { ...recall.fsrs, state: 1, reps: 1, due: NOW + 60 * SEC } })
    await grade(d, recognize.id, 3, { now: NOW, durationMs: 1000 })
    expect((await d.cards.get(recall.id))?.buriedUntil).toBeUndefined()
    d.close()
  })

  it('writes an srs log with deckId and newNote only for the first grade of a word', async () => {
    const d = fresh()
    await d.decks.add(deck('d1', 'Bài 1'))
    const [a] = await addWords(d, 'd1', ['あ'])
    const recognize = await cardOf(d, a.id)
    const recall = await cardOf(d, a.id, 'recall')
    await grade(d, recognize.id, 3, { now: NOW, durationMs: 1500, typedAnswer: 'a' })
    await grade(d, recall.id, 3, { now: NOW + DAY, durationMs: 900 })
    const logs = await d.reviewLogs.orderBy('reviewedAt').toArray()
    expect(logs).toHaveLength(2)
    expect(logs[0]).toMatchObject({
      cardId: recognize.id,
      rating: 3,
      reviewedAt: NOW,
      durationMs: 1500,
      typedAnswer: 'a',
      mode: 'srs',
      deckId: 'd1',
      newNote: true,
    })
    expect(logs[0].fsrsLog).toMatchObject({ rating: 3, state: 0, review: NOW })
    expect(logs[1]).toMatchObject({ cardId: recall.id, mode: 'srs', deckId: 'd1', newNote: false })
    expect('typedAnswer' in logs[1]).toBe(false)
    d.close()
  })

  it('marks newNote on the first srs grade even when a practice log exists', async () => {
    const d = fresh()
    await d.decks.add(deck('d1', 'Bài 1'))
    const [a] = await addWords(d, 'd1', ['あ'])
    const recognize = await cardOf(d, a.id)
    await d.reviewLogs.add({
      id: 'practice-1',
      cardId: recognize.id,
      rating: 3,
      reviewedAt: NOW - 60 * SEC,
      durationMs: 1000,
      mode: 'practice',
      fsrsLog: { rating: 3, state: 0, due: NOW, stability: 0, difficulty: 0, scheduled_days: 0, learning_steps: 0, review: NOW },
      deckId: 'd1',
    })
    await grade(d, recognize.id, 3, { now: NOW, durationMs: 1000 })
    const log = await d.reviewLogs.where('mode').equals('srs').first()
    expect(log?.newNote).toBe(true)
    d.close()
  })

  it('marks newNote again for a word whose progress was reset', async () => {
    const d = fresh()
    await d.decks.add(deck('d1', 'Bài 1'))
    const [a] = await addWords(d, 'd1', ['あ'])
    const recognize = await cardOf(d, a.id)
    const recall = await cardOf(d, a.id, 'recall')
    await grade(d, recognize.id, 3, { now: NOW, durationMs: 1000 })
    await grade(d, recall.id, 3, { now: NOW + DAY, durationMs: 1000 })
    await resetProgress(d, [a.id], NOW + 2 * DAY)
    await grade(d, recognize.id, 3, { now: NOW + 2 * DAY, durationMs: 1000 })
    const logs = await d.reviewLogs.orderBy('reviewedAt').toArray()
    expect(logs.map((l) => l.newNote)).toEqual([true, false, true])
    d.close()
  })

  it('undo three times', async () => {
    const d = fresh()
    await d.decks.add(deck('d1', 'Bài 1'))
    await addWords(d, 'd1', ['あ', 'い', 'う', 'え'])
    const queryAt = NOW + 10 * SEC
    const snapshot = async () => ({
      cards: (await d.cards.toArray()).sort((x, y) => (x.id < y.id ? -1 : 1)),
      logs: (await d.reviewLogs.toArray()).sort((x, y) => (x.id < y.id ? -1 : 1)),
      counts: (await loadQueue(d, { ...all, now: queryAt })).counts,
    })

    const snaps = []
    const ratings = [1, 3, 4] as const
    for (const [i, rating] of ratings.entries()) {
      snaps.push(await snapshot())
      const next = (await loadQueue(d, { ...all, now: NOW + i * SEC })).queue[0]
      await grade(d, next.id, rating, { now: NOW + i * SEC, durationMs: 1000 })
    }
    expect(undoDepth()).toBe(3)
    expect(await d.reviewLogs.count()).toBe(3)
    expect((await d.cards.filter((c) => c.buriedUntil !== undefined).toArray()).length).toBe(3)

    for (let i = 2; i >= 0; i--) {
      expect(await undo(d)).toBe(true)
      expect(await snapshot()).toStrictEqual(snaps[i])
    }
    expect(undoDepth()).toBe(0)
    expect(await undo(d)).toBe(false)
    d.close()
  })

  it('undo returns false on a fresh db, even with entries for another db', async () => {
    const d = fresh()
    await d.decks.add(deck('d1', 'Bài 1'))
    const [a] = await addWords(d, 'd1', ['あ'])
    await grade(d, (await cardOf(d, a.id)).id, 3, { now: NOW, durationMs: 1000 })
    const other = fresh()
    expect(await undo(other)).toBe(false)
    expect(await d.reviewLogs.count()).toBe(1)
    clearUndo()
    expect(undoDepth()).toBe(0)
    expect(await undo(d)).toBe(false)
    d.close()
    other.close()
  })

  it('parent deck includes children', async () => {
    const d = fresh()
    await d.decks.bulkAdd([deck('n3', 'N3'), deck('bai5', 'Bài 5', 'n3'), deck('bai6', 'Bài 6', 'n3')])
    const [n5] = await addWords(d, 'bai5', ['五'])
    const [n6] = await addWords(d, 'bai6', ['六'])
    const only5 = await loadQueue(d, { deckIds: ['bai5'], direction: 'mixed', now: NOW })
    expect(only5.queue.map((c) => c.noteId)).toEqual([n5.id])
    const both = await loadQueue(d, { deckIds: ['n3'], direction: 'mixed', now: NOW })
    expect(both.queue.map((c) => c.noteId).sort()).toEqual([n5.id, n6.id].sort())
    d.close()
  })

  it('leech auto-suspend', async () => {
    const d = fresh()
    await saveSettings(d, { leechAutoSuspend: true })
    await d.decks.add(deck('d1', 'Bài 1'))
    const [a] = await addWords(d, 'd1', ['あ'])
    const card = await cardOf(d, a.id)
    await d.cards.update(card.id, {
      fsrs: {
        due: NOW - DAY,
        stability: 5,
        difficulty: 6,
        scheduled_days: 5,
        learning_steps: 0,
        reps: 20,
        lapses: 7,
        state: 2,
        last_review: NOW - 6 * DAY,
      },
    })
    await grade(d, card.id, 1, { now: NOW, durationMs: 1000 })
    const graded = await d.cards.get(card.id)
    expect(graded?.fsrs.lapses).toBe(8)
    expect(graded?.suspended).toBe(true)
    expect(await undo(d)).toBe(true)
    expect((await d.cards.get(card.id))?.suspended).toBe(false)
    d.close()
  })

  it('does not re-suspend an unsuspended leech on a grade that adds no lapse', async () => {
    const d = fresh()
    await saveSettings(d, { leechAutoSuspend: true })
    await d.decks.add(deck('d1', 'Bài 1'))
    const [a] = await addWords(d, 'd1', ['あ'])
    const card = await cardOf(d, a.id)
    await d.cards.update(card.id, {
      suspended: false,
      fsrs: { ...card.fsrs, state: 2, reps: 20, lapses: 9, stability: 5, difficulty: 6, due: NOW - DAY, last_review: NOW - 6 * DAY },
    })
    await grade(d, card.id, 3, { now: NOW, durationMs: 1000 })
    const graded = await d.cards.get(card.id)
    expect(graded?.fsrs.lapses).toBe(9)
    expect(graded?.suspended).toBe(false)
    d.close()
  })

  it('does not suspend a leech when leechAutoSuspend is off', async () => {
    const d = fresh()
    await d.decks.add(deck('d1', 'Bài 1'))
    const [a] = await addWords(d, 'd1', ['あ'])
    const card = await cardOf(d, a.id)
    await d.cards.update(card.id, {
      fsrs: { ...card.fsrs, state: 2, reps: 20, lapses: 9, stability: 5, difficulty: 6, due: NOW - DAY, last_review: NOW - 6 * DAY },
    })
    await grade(d, card.id, 1, { now: NOW, durationMs: 1000 })
    expect((await d.cards.get(card.id))?.suspended).toBe(false)
    d.close()
  })
})

describe('daily new limit', () => {
  /** newPerDay 1; grades word あ with Easy at `gradedAt`, returns counts.new at 04:00 that morning. */
  async function newCountAt4(gradedAt: number) {
    const d = fresh()
    await saveSettings(d, { newPerDay: 1, dayStartsAt: 4 })
    await d.decks.add(deck('d1', 'Bài 1'))
    const [a] = await addWords(d, 'd1', ['あ', 'い', 'う'], t('2026-12-10T00:00:00+07:00'))
    await grade(d, (await cardOf(d, a.id)).id, 4, { now: gradedAt, durationMs: 1000 })
    const { counts } = await loadQueue(d, { ...all, now: t('2026-12-10T04:00:00+07:00') })
    d.close()
    return counts.new
  }

  it('does not count a word introduced at 03:59 against the new day starting at 04:00', async () => {
    expect(await newCountAt4(t('2026-12-10T03:59:00+07:00'))).toBe(1)
  })

  it('counts a word introduced at 04:00 against that day', async () => {
    expect(await newCountAt4(t('2026-12-10T04:00:00+07:00'))).toBe(0)
  })

  it('addExtraNew raises the limit for today only', async () => {
    const d = fresh()
    await saveSettings(d, { newPerDay: 1 })
    await d.decks.add(deck('d1', 'Bài 1'))
    await addWords(d, 'd1', ['あ', 'い', 'う', 'え'])
    expect((await loadQueue(d, { ...all, now: NOW })).counts.new).toBe(1)
    await addExtraNew(d, 1, NOW)
    await addExtraNew(d, 1, NOW)
    expect(await getMeta(d, 'extraNew:2026-12-10')).toBe(2)
    expect((await loadQueue(d, { ...all, now: NOW })).counts.new).toBe(3)
    expect((await loadQueue(d, { ...all, now: NOW + DAY })).counts.new).toBe(1)
    d.close()
  })
})

describe('loadQueue reads notes only for the head of the queue', () => {
  it('orders new words by age from the index and returns the notes of the first HEAD_NOTES cards', async () => {
    const d = fresh()
    await saveSettings(d, { newPerDay: 100, enabledKinds: ['recognize'] })
    await d.decks.add(deck('d1', 'Bài 1'))
    const words = Array.from({ length: HEAD_NOTES + 5 }, (_, i) => `w${String(i).padStart(2, '0')}`)
    const notes = await addWords(d, 'd1', [...words].reverse())
    const { queue, notes: loaded, counts, newIds } = await loadQueue(d, { ...all, now: NOW })
    expect(counts.new).toBe(words.length)
    // Oldest first: addWords gave the reversed list increasing createdAt.
    expect(queue.map((c) => c.noteId)).toEqual(notes.map((n) => n.id))
    expect(newIds.size).toBe(words.length)
    expect([...loaded.keys()]).toEqual(notes.slice(0, HEAD_NOTES).map((n) => n.id))
    expect(loaded.get(notes[0].id)).toEqual(notes[0])
    d.close()
  })
})
