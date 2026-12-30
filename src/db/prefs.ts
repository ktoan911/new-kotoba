import { WEEKLY_SEEN_KEY } from '../lib/weekly'
import type { KotobaDB } from './db'
import { getMeta, setMeta } from './settings'

/**
 * The learner's own data kept in `meta` that travels with the account like the cards (the sync's `prefs`):
 * the settings, the Tra từ history and deck, the Luyện giao tiếp level, the Quiz options, the last weekly report opened.
 * Everything else in `meta` belongs to the device (backups, reminders shown, today's "Học thêm").
 */
export const SYNCED_META_KEYS: readonly string[] = ['settings', 'lookupHistory', 'lookupDeck', 'kaiwaLevel', 'quizOptions', WEEKLY_SEEN_KEY]

/** Where they were kept on the device before they went online (localStorage key → meta key). */
const FROM_LOCAL: Record<string, string> = {
  'kotoba.lookupHistory': 'lookupHistory',
  'kotoba.lookupDeck': 'lookupDeck',
  'kotoba.kaiwa.level': 'kaiwaLevel',
}

/**
 * Once per device: the values this device kept in localStorage move into `meta` (so they sync), unless the
 * account already brought its own. Quiet on failure: the old values just stay where they were.
 */
export async function moveLocalPrefs(d: KotobaDB): Promise<void> {
  let storage: Storage
  try {
    storage = localStorage
  } catch {
    return
  }
  for (const [local, key] of Object.entries(FROM_LOCAL)) {
    let raw: string | null
    try {
      raw = storage.getItem(local)
    } catch {
      continue
    }
    if (raw === null) continue
    try {
      if ((await getMeta(d, key)) === undefined) {
        let value: unknown = raw
        if (key === 'lookupHistory') value = JSON.parse(raw) as unknown
        await setMeta(d, key, value)
      }
      storage.removeItem(local)
    } catch {
      // kept in localStorage: tried again next start
    }
  }
}
