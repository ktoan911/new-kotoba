import { describe, expect, it } from 'vitest'
import { createDb, type KotobaDB } from './db'
import { createDeck, gatherDecks } from './decks'
import { addNote } from './notes'
import { ensurePlanned, ensureTodayPlan, markTodayDone, readRoadmap, recordUse, setRoadmapOptions, todaysPlanNew } from './roadmap'
import { getSettings } from './settings'
import { grade, loadQueue } from './study'
import { newId } from '../lib/ids'

const fresh = () => createDb(`t-${newId()}`)
const NOW = new Date('2026-12-10T10:00:00+07:00').getTime()
const DAY = 86_400_000

/** A deck with `n` words, created a minute apart (oldest first), its plan started with 3 new words a day. */
async function seed(d: KotobaDB, n = 8) {
  const deck = await createDeck(d, { name: 'Bài 1' }, NOW - 30 * DAY)
  const notes = []
  for (let i = 0; i < n; i++) notes.push(await addNote(d, deck.id, { front: `w${i}`, back: `nghĩa ${i}` }, NOW - 30 * DAY + i * 60_000))
  await setRoadmapOptions(d, deck.id, { off: false, batch: 3 })
  return { deck, notes }
}

const cardOf = async (d: KotobaDB, noteId: string) => (await d.cards.where('noteId').equals(noteId).first())!

async function learn(d: KotobaDB, noteId: string, now: number) {
  await grade(d, (await cardOf(d, noteId)).id, 3, { now, durationMs: 1000 })
}

describe('Lộ trình học (db)', () => {
  it("plans the first day and Học gives exactly today's new words", async () => {
    const d = fresh()
    const { deck, notes } = await seed(d)
    const settings = await getSettings(d)
    const view = await ensureTodayPlan(d, deck.id, NOW, settings)
    expect(view!.plan.kind).toBe('hoc')
    expect(view!.plan.newIds).toEqual(notes.slice(0, 3).map((n) => n.id))
    expect(view!.dayNumber).toBe(1)

    const q = await loadQueue(d, { deckIds: [deck.id], now: NOW, settings })
    expect(q.counts.new).toBe(3)
    expect(new Set(q.queue.map((c) => c.noteId))).toEqual(new Set(notes.slice(0, 3).map((n) => n.id)))
    // Two decks selected: no plan, the usual limits.
    const other = await createDeck(d, { name: 'Khác' }, NOW)
    const decks = await d.decks.toArray()
    expect(todaysPlanNew(decks, [deck.id, other.id], NOW, settings.dayStartsAt)).toBeUndefined()
    expect(todaysPlanNew(decks, [deck.id], NOW, settings.dayStartsAt)?.size).toBe(3)
    d.close()
  })

  it('the words a day left unlearnt come first the next study day, after days off, topped up to the batch', async () => {
    const d = fresh()
    const { deck, notes } = await seed(d)
    const settings = await getSettings(d)
    await ensureTodayPlan(d, deck.id, NOW, settings)
    await learn(d, notes[0].id, NOW + 1000)

    // Three days later (two days not studied): w1 and w2, the rest of that day, then w3.
    const later = NOW + 3 * DAY
    const view = await ensureTodayPlan(d, deck.id, later, settings)
    expect(view!.plan.kind).toBe('hoc')
    expect(view!.plan.newIds).toEqual([notes[1].id, notes[2].id, notes[3].id])
    const stored = (await d.decks.get(deck.id))!.roadmap!.days
    expect(stored).toHaveLength(2)
    expect(stored[0].done).toBe(false)
    d.close()
  })

  it('a finished day counts, even when finished late, and the plan moves on', async () => {
    const d = fresh()
    const { deck, notes } = await seed(d)
    const settings = await getSettings(d)
    await ensureTodayPlan(d, deck.id, NOW, settings)
    for (const n of notes.slice(0, 3)) await learn(d, n.id, NOW + 1000)
    const next = await ensureTodayPlan(d, deck.id, NOW + DAY, settings)
    expect((await d.decks.get(deck.id))!.roadmap!.days[0].done).toBe(true)
    expect(next!.dayNumber).toBe(2)
    expect(next!.plan.newIds).toEqual(notes.slice(3, 6).map((n) => n.id))
    // Learnt yesterday, never used: Đặt câu today.
    expect(next!.plan.sentenceIds).toEqual(notes.slice(0, 3).map((n) => n.id))
    d.close()
  })

  it("makes today's plan again when an older version planned it, keeping the words learnt from it", async () => {
    const d = fresh()
    const { deck, notes } = await seed(d)
    const settings = await getSettings(d)
    const today = (await ensureTodayPlan(d, deck.id, NOW, settings))!.plan.day
    const old = { day: today, sentenceIds: [], kaiwaIds: [], done: false, reason: '' }
    // A practice day without new words.
    await d.decks.update(deck.id, { roadmap: { batch: 3, days: [{ ...old, kind: 'luyen', newIds: [] }] } })
    await ensurePlanned(d, deck.id, NOW, settings)
    let days = (await d.decks.get(deck.id))!.roadmap!.days
    expect(days).toHaveLength(1)
    expect(days[0]).toMatchObject({ kind: 'hoc', newIds: notes.slice(0, 3).map((n) => n.id) })
    // A short day, already learnt: topped up to the batch, once.
    await learn(d, notes[0].id, NOW + 1000)
    await d.decks.update(deck.id, { roadmap: { batch: 3, days: [{ ...old, kind: 'hoc', newIds: [notes[0].id], done: true }] } })
    await ensurePlanned(d, deck.id, NOW + 2000, settings)
    await ensurePlanned(d, deck.id, NOW + 3000, settings)
    days = (await d.decks.get(deck.id))!.roadmap!.days
    expect(days).toHaveLength(1)
    expect(days[0]).toMatchObject({ done: false, newIds: notes.slice(0, 3).map((n) => n.id) })
    d.close()
  })

  it('without the AI there are no practice steps', async () => {
    const d = fresh()
    const { deck, notes } = await seed(d)
    const settings = await getSettings(d)
    await ensureTodayPlan(d, deck.id, NOW, settings, false)
    for (const n of notes.slice(0, 3)) await learn(d, n.id, NOW + 1000)
    await ensurePlanned(d, deck.id, NOW + DAY, settings, false)
    const plan = (await d.decks.get(deck.id))!.roadmap!.days.at(-1)!
    expect(plan.sentenceIds).toEqual([])
    expect(plan.kaiwaIds).toEqual([])
    d.close()
  })

  it('records the words used in Đặt câu and Nhập vai, which ticks the steps off', async () => {
    const d = fresh()
    const { deck, notes } = await seed(d)
    const settings = await getSettings(d)
    await ensureTodayPlan(d, deck.id, NOW, settings)
    for (const n of notes.slice(0, 3)) await learn(d, n.id, NOW + 1000)
    const view = await ensureTodayPlan(d, deck.id, NOW + DAY, settings)
    await recordUse(d, view!.plan.sentenceIds, 'sentence', NOW + DAY + 1000)
    await recordUse(d, [notes[0].id], 'sentence', NOW + DAY + 2000)
    expect((await d.notes.get(notes[0].id))!.usage).toEqual({ sentence: 2, kaiwa: 0, sentenceAt: NOW + DAY + 2000 })
    const read = await readRoadmap(d, deck.id, NOW + DAY + 3000, settings)
    expect(read!.steps.find((s) => s.key === 'sentence')).toMatchObject({ done: 3, finished: true })
    expect(read!.steps.find((s) => s.key === 'new')).toMatchObject({ done: 0, finished: false })
    await markTodayDone(d, deck.id, view!.plan.day)
    expect((await d.decks.get(deck.id))!.roadmap!.days.at(-1)!.done).toBe(true)
    d.close()
  })

  it('a plan turned off or a deck in "Chỉ học từ gắn sao" plans nothing', async () => {
    const d = fresh()
    const { deck } = await seed(d)
    const settings = await getSettings(d)
    await setRoadmapOptions(d, deck.id, { off: true })
    expect(await ensureTodayPlan(d, deck.id, NOW, settings)).toBeNull()
    await setRoadmapOptions(d, deck.id, { off: false })
    await d.decks.update(deck.id, { starredOnlyUntil: NOW + DAY })
    expect(await ensureTodayPlan(d, deck.id, NOW, settings)).toBeNull()
    expect((await readRoadmap(d, deck.id, NOW, settings))!.active).toBe(false)
    d.close()
  })
})

describe('gatherDecks', () => {
  it('puts the chosen decks under a new deck, keeping them', async () => {
    const d = fresh()
    const a = await createDeck(d, { name: 'Bài 1' }, NOW)
    const b = await createDeck(d, { name: 'Bài 2' }, NOW)
    const sub = await createDeck(d, { name: 'Phần A', parentId: a.id }, NOW)
    await addNote(d, a.id, { front: 'あ', back: 'a' }, NOW)
    const id = await gatherDecks(d, [a.id, b.id, sub.id], ' N5 ', 'parent')
    expect((await d.decks.get(id))!.name).toBe('N5')
    expect((await d.decks.get(a.id))!.parentId).toBe(id)
    expect((await d.decks.get(b.id))!.parentId).toBe(id)
    // A chosen deck inside another chosen one goes along with it.
    expect((await d.decks.get(sub.id))!.parentId).toBe(a.id)
    d.close()
  })

  it('merges the chosen decks into a new one', async () => {
    const d = fresh()
    const a = await createDeck(d, { name: 'Bài 1' }, NOW)
    const b = await createDeck(d, { name: 'Bài 2' }, NOW)
    const n1 = await addNote(d, a.id, { front: 'あ', back: 'a' }, NOW)
    const n2 = await addNote(d, b.id, { front: 'い', back: 'i' }, NOW)
    const id = await gatherDecks(d, [a.id, b.id], 'Gộp', 'merge')
    expect(await d.decks.get(a.id)).toBeUndefined()
    expect(await d.decks.get(b.id)).toBeUndefined()
    expect((await d.notes.get(n1.id))!.deckId).toBe(id)
    expect((await d.notes.get(n2.id))!.deckId).toBe(id)
    d.close()
  })

  it('needs two decks and a name', async () => {
    const d = fresh()
    const a = await createDeck(d, { name: 'Bài 1' }, NOW)
    const b = await createDeck(d, { name: 'Bài 2' }, NOW)
    await expect(gatherDecks(d, [a.id], 'X', 'parent')).rejects.toThrow('ít nhất hai tập')
    await expect(gatherDecks(d, [a.id, b.id], '  ', 'parent')).rejects.toThrow('đặt tên')
    expect(await d.decks.count()).toBe(2)
    d.close()
  })
})
