import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { getDb } from '../db/db'
import { getSettings, withDefaults } from '../db/settings'
import { loadQueue } from '../db/study'
import type { Settings } from '../db/types'
import { useSessionDueCount } from './sessionDueCount'

/** Re-runs the query whenever the tables it read change (Dexie liveQuery). */
export { useLiveQuery }

const TICK_MS = 60_000

/** Changes once a minute, so time-based queries pick up cards that became due and the 4:00 rollover. */
export function useMinuteTick(): number {
  const [tick, setTick] = useState(0)
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), TICK_MS)
    return () => clearInterval(id)
  }, [])
  return tick
}

/** The current time, refreshed once a minute (time-based UI such as the reminder and the day rollover). */
export function useNow(): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), TICK_MS)
    return () => clearInterval(id)
  }, [])
  return now
}

/** Current settings, or `undefined` while the first read is pending. */
export function useSettings(): Settings | undefined {
  return useLiveQuery(() => getSettings(getDb()), [])
}

/**
 * Cards left today in the selected decks and direction (New + Learning + Review), for a live query.
 * Dexie only observes reads made inside the live query's zone, and a native `await` (of `getSettings`,
 * or even of a Dexie promise, depending on the runtime) can leave it; the badge froze in Chromium.
 * So the settings row is read with a Dexie promise and the queue load starts inside its `.then`.
 */
export function countDue(): Promise<number> {
  const d = getDb()
  return d.meta
    .get('settings')
    .then((row) => {
      const s = withDefaults(row?.value as Partial<Settings> | undefined)
      return loadQueue(d, { deckIds: s.selectedDeckIds, direction: s.cardDirection, settings: s })
    })
    .then(({ counts }) => counts.new + counts.learning + counts.review)
}

/** Last count the badge showed, kept when a later count fails. */
let lastDueCount = 0

/**
 * `countDue` that never rejects: the badge lives in the layout, above every route's error boundary, so a
 * failed count (a transient IndexedDB error, or data the queue cannot handle) must not take the whole app
 * down. It keeps showing the last count instead; the next DB change or minute tick tries again.
 */
export function countDueSafe(): Promise<number> {
  return countDue().then(
    (n) => (lastDueCount = n),
    (e: unknown) => {
      console.warn('Kotoba: không đếm được số thẻ cần học', e)
      return lastDueCount
    },
  )
}

/**
 * Cards left today in the user's selected decks and direction: New + Learning + Review, as Học shows.
 * While Học is open its session already knows the number, so the badge takes it from there and this
 * live query reads nothing (and so never re-runs on a grade): one queue build per grade, not two.
 */
export function useDueCount(): number {
  const tick = useMinuteTick()
  const session = useSessionDueCount()
  const fromSession = session !== undefined
  const counted = useLiveQuery(() => (fromSession ? Promise.resolve(0) : countDueSafe()), [tick, fromSession], 0)
  return session ?? counted
}
