import type { KotobaDB } from './db'
import { getSettings } from './settings'
import type { Card, Note, ReviewLog } from './types'
import {
  computeStreak,
  forecast,
  heatmap,
  newPerWeek,
  retention,
  statusDistribution,
  studyTimeToday,
  topLapses,
  type NoteStatus,
} from '../lib/stats'

export interface StatsData {
  streak: { current: number; longest: number }
  retention: number | null
  studyTimeTodayMs: number
  totalNotes: number
  matureNotes: number
  forecast30: number[]
  heatmap: Map<string, number>
  distribution: Record<NoteStatus, number>
  newPerWeek: number[]
  topLapses: { note: Note; lapses: number }[]
  desiredRetention: number
  minDailyGoal: number
}

/**
 * Reads the tables once and runs the pure computations of `lib/stats`. Every read starts before the
 * first `await`, so this is safe inside a live query (see README "Truy vấn sống").
 */
export async function loadStats(d: KotobaDB, now = Date.now()): Promise<StatsData> {
  const [settings, notes, cards, logs] = await Promise.all([
    getSettings(d),
    d.notes.toArray(),
    d.cards.toArray(),
    d.reviewLogs.toArray() as Promise<ReviewLog[]>,
  ])
  const cardsByNote = new Map<string, Card[]>()
  for (const c of cards) {
    const list = cardsByNote.get(c.noteId)
    if (list) list.push(c)
    else cardsByNote.set(c.noteId, [c])
  }
  const distribution = statusDistribution(notes, cardsByNote)
  return {
    streak: computeStreak(logs, settings.minDailyGoal, now, settings.dayStartsAt),
    retention: retention(logs, now),
    studyTimeTodayMs: studyTimeToday(logs, now, settings.dayStartsAt),
    totalNotes: notes.length,
    matureNotes: distribution.mature,
    forecast30: forecast(cards, now, 30, settings.dayStartsAt),
    heatmap: heatmap(logs, now, settings.dayStartsAt),
    distribution,
    newPerWeek: newPerWeek(logs, now),
    topLapses: topLapses(notes, cardsByNote),
    desiredRetention: settings.desiredRetention,
    minDailyGoal: settings.minDailyGoal,
  }
}
