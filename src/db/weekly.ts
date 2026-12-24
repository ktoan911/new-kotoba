import { shiftWeek, weeklyReport, type WeeklyReport } from '../lib/weekly'
import type { KotobaDB } from './db'

/** The report of the week starting at `start` (see lib/weekly), from every deck. */
export function loadWeeklyReport(d: KotobaDB, start: number, dayStartsAt: number): Promise<WeeklyReport> {
  return d.transaction('r', [d.reviewLogs, d.cards, d.notes, d.decks], async () => {
    const from = shiftWeek(start, -1, dayStartsAt)
    const to = shiftWeek(start, 1, dayStartsAt)
    const logs = await d.reviewLogs.where('reviewedAt').between(from, to, true, false).toArray()
    const cardIds = [...new Set(logs.map((l) => l.cardId))]
    const cards = await d.cards.bulkGet(cardIds)
    const noteOfCard = new Map<string, string>()
    for (const c of cards) if (c) noteOfCard.set(c.id, c.noteId)
    const notes = new Map<string, { front: string; back: string; usage?: { sentenceAt?: number; kaiwaAt?: number } }>()
    // Every note: the week's Đặt câu / Nhập vai uses are on notes not answered this week too.
    await d.notes.each((n) => {
      notes.set(n.id, { front: n.front, back: n.back, usage: n.usage })
    })
    const roadmapDone: string[] = []
    await d.decks.each((x) => {
      for (const day of x.roadmap?.days ?? []) if (day.done) roadmapDone.push(day.day)
    })
    return weeklyReport({ start, dayStartsAt, logs, noteOfCard, notes, roadmapDone })
  })
}
