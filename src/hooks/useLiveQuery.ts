import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { getDb } from '../db/db'
import { getSettings, withDefaults } from '../db/settings'
import { loadQueue } from '../db/study'
import type { Settings } from '../db/types'

/** Re-runs the query whenever the tables it read change (Dexie liveQuery). */
export { useLiveQuery }

const TICK_MS = 60_000

/** Changes once a minute, so time-based queries pick up cards that became due and the 4:00 rollover. */
function useMinuteTick(): number {
  const [tick, setTick] = useState(0)
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), TICK_MS)
    return () => clearInterval(id)
  }, [])
  return tick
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

/** Cards left today in the user's selected decks and direction: New + Learning + Review, as Học shows. */
export function useDueCount(): number {
  const tick = useMinuteTick()
  return useLiveQuery(countDue, [tick], 0)
}
