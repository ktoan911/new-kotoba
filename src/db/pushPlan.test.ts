import { describe, expect, it } from 'vitest'
import { readPlan } from '../account/pushProtocol'
import { newId } from '../lib/ids'
import { dayKey } from '../lib/srs/day'
import { createDb } from './db'
import { createDeck } from './decks'
import { addNote } from './notes'
import { buildPushPlan, PLAN_DAYS } from './pushPlan'
import { ensureTodayPlan } from './roadmap'
import { getSettings } from './settings'
import { grade } from './study'

const NOW = new Date('2026-12-10T10:00:00+07:00').getTime()

describe('buildPushPlan', () => {
  it("counts today's cards, the days ahead, the Lộ trình left and this week, in the protocol's shape", async () => {
    const d = createDb(`t-${newId()}`)
    const deck = await createDeck(d, { name: 'Bài 1' }, NOW - 9 * 86_400_000)
    const notes = []
    for (let i = 0; i < 4; i++) notes.push(await addNote(d, deck.id, { front: `w${i}`, back: `nghĩa ${i}` }, NOW - 9 * 86_400_000 + i))
    const s = await getSettings(d)

    const first = await buildPushPlan(d, NOW)
    expect(first.days).toHaveLength(PLAN_DAYS)
    expect(first.days[0]).toEqual({ day: dayKey(NOW, s.dayStartsAt), reviews: 0, newWords: 4 })
    expect(first.doneDay).toBeUndefined()
    expect(first.week).toBeUndefined()
    expect(readPlan(JSON.parse(JSON.stringify(first)))).toEqual(first)

    // Every word learnt yesterday, so today has Đặt câu left: not done, and the reminder says so.
    await ensureTodayPlan(d, deck.id, NOW - 86_400_000, s)
    for (const n of notes) {
      const card = (await d.cards.where('noteId').equals(n.id).first())!
      await grade(d, card.id, 4, { now: NOW - 86_400_000 + 1000, durationMs: 1000 })
    }
    await ensureTodayPlan(d, deck.id, NOW, s)
    const later = await buildPushPlan(d, NOW)
    expect(later.roadmap?.day).toBe(dayKey(NOW, s.dayStartsAt))
    expect(later.roadmap?.text).toMatch(/^đặt câu với 4 từ/)
    expect(later.doneDay).toBeUndefined()
    expect(later.week?.text).toMatch(/^1\/7 ngày học · 4 từ mới · 4 lượt ôn/)
    d.close()
  })
})
