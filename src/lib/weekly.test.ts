import { describe, expect, it } from 'vitest'
import type { ReviewLog } from '../db/types'
import { latestReportWeek, reportLine, reportReadyAt, shiftWeek, weekKey, weeklyReport, weekStart } from './weekly'

const at = (y: number, m: number, d: number, h = 10) => new Date(y, m - 1, d, h).getTime()

let n = 0
function log(cardId: string, reviewedAt: number, over: Partial<ReviewLog> = {}): ReviewLog {
  return {
    id: `l${n++}`,
    cardId,
    rating: 3,
    reviewedAt,
    durationMs: 6000,
    mode: 'srs',
    fsrsLog: {} as ReviewLog['fsrsLog'],
    deckId: 'd',
    ...over,
  }
}

describe('weeks', () => {
  it('a week runs Monday to Sunday in study days', () => {
    // Thu 24 Dec 2026 → Mon 21 Dec, 04:00.
    expect(weekStart(at(2026, 12, 24), 4)).toBe(at(2026, 12, 21, 4))
    // Mon 28 Dec at 02:00 is still Sunday's study day.
    expect(weekStart(at(2026, 12, 28, 2), 4)).toBe(at(2026, 12, 21, 4))
    expect(weekStart(at(2026, 12, 28, 5), 4)).toBe(at(2026, 12, 28, 4))
    expect(weekKey(at(2026, 12, 21, 4), 4)).toBe('2026-12-21')
    expect(shiftWeek(at(2026, 12, 21, 4), -1, 4)).toBe(at(2026, 12, 14, 4))
  })

  it('the report is ready from Sunday 18:00', () => {
    const start = at(2026, 12, 21, 4)
    expect(reportReadyAt(start)).toBe(at(2026, 12, 27, 18))
    expect(latestReportWeek(at(2026, 12, 27, 17), 4)).toBe(at(2026, 12, 14, 4))
    expect(latestReportWeek(at(2026, 12, 27, 18), 4)).toBe(start)
    expect(latestReportWeek(at(2026, 12, 29), 4)).toBe(start)
  })
})

describe('weeklyReport', () => {
  const start = at(2026, 12, 21, 4)
  const notes = new Map([
    ['n1', { front: '食べる', back: 'ăn' }],
    ['n2', { front: '飲む', back: 'uống', usage: { sentenceAt: at(2026, 12, 22), kaiwaAt: at(2026, 12, 23) } }],
    ['n3', { front: '行く', back: 'đi', usage: { sentenceAt: at(2026, 12, 10) } }],
  ])
  const noteOfCard = new Map([
    ['c1', 'n1'],
    ['c2', 'n2'],
    ['c3', 'n3'],
  ])
  const logs = [
    log('c1', at(2026, 12, 21), { newNote: true, rating: 1 }),
    log('c1', at(2026, 12, 21, 11), { rating: 1 }),
    log('c1', at(2026, 12, 23), { rating: 3 }),
    log('c2', at(2026, 12, 23), { newNote: true }),
    log('c3', at(2026, 12, 27, 23)),
    // Monday 02:00: still Sunday's study day.
    log('c3', at(2026, 12, 28, 2)),
    // The next week, and the week before.
    log('c3', at(2026, 12, 28, 9)),
    log('c3', at(2026, 12, 15), { newNote: true }),
  ]

  it('counts the week and compares it with the one before', () => {
    const r = weeklyReport({ start, dayStartsAt: 4, logs, noteOfCard, notes, roadmapDone: ['2026-12-22', '2026-12-22', '2026-12-29'] })
    expect(r.week).toBe('2026-12-21')
    expect(r).toMatchObject({ daysStudied: 3, reviews: 6, newWords: 2, minutes: 1 })
    expect(r.accuracy).toBeCloseTo(4 / 6)
    expect(r.perDay).toEqual([2, 0, 2, 0, 0, 0, 2])
    expect(r.newList.map((w) => w.front)).toEqual(['食べる', '飲む'])
    expect(r.hard).toEqual([{ noteId: 'n1', front: '食べる', back: 'ăn', again: 2 }])
    expect(r).toMatchObject({ sentenceWords: 1, kaiwaWords: 1, usedWords: 1, roadmapDays: 1 })
    expect(r.previous).toMatchObject({ daysStudied: 1, reviews: 1, newWords: 1 })
    expect(reportLine(r)).toBe('3/7 ngày học · 2 từ mới · 6 lượt ôn · nhớ đúng 67% · dùng 1 từ khi luyện')
  })

  it('an empty week', () => {
    const r = weeklyReport({ start, dayStartsAt: 4, logs: [], noteOfCard, notes: new Map(), roadmapDone: [] })
    expect(r).toMatchObject({ daysStudied: 0, reviews: 0, accuracy: null, hard: [], newList: [] })
    expect(reportLine(r)).toBe('0/7 ngày học · 0 từ mới · 0 lượt ôn')
  })
})
