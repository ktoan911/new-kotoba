import type { KotobaDB } from './db'
import type { Settings } from './types'

export const DEFAULT_SETTINGS: Settings = {
  newPerDay: 10,
  maxReviewsPerDay: 200,
  desiredRetention: 0.9,
  learningSteps: ['1m', '10m'],
  relearningSteps: ['10m'],
  dayStartsAt: 4,
  enabledKinds: ['recognize', 'recall'],
  reminderTime: '20:00',
  autoPlayAudio: false,
  showHanviet: true,
  furiganaMode: 'auto',
  minDailyGoal: 5,
  streakFreezesPerWeek: 1,
  theme: 'auto',
  maximumInterval: 3650,
  enableFuzz: true,
  speechRate: 1,
  leechAutoSuspend: false,
  studyMode: 'flip',
  cardDirection: 'mixed',
  selectedDeckIds: [],
  notificationsEnabled: false,
}

export async function getMeta<T>(d: KotobaDB, key: string): Promise<T | undefined> {
  const row = await d.meta.get(key)
  return row?.value as T | undefined
}

export async function setMeta(d: KotobaDB, key: string, value: unknown): Promise<void> {
  await d.meta.put({ key, value })
}

/** Settings from the stored `meta['settings']` value, defaults filling missing fields (a fresh copy). */
export function withDefaults(stored: Partial<Settings> | undefined): Settings {
  return structuredClone({ ...DEFAULT_SETTINGS, ...stored })
}

export async function getSettings(d: KotobaDB): Promise<Settings> {
  return withDefaults(await getMeta<Partial<Settings>>(d, 'settings'))
}

export type SettingsPatch = Partial<Settings> | ((current: Settings) => Partial<Settings>)

/**
 * Merges a patch into the stored settings. Read, merge and write happen in one transaction, so concurrent
 * saves of different fields never lose each other. A function patch is computed from the stored value
 * (not from a possibly stale copy in the UI). Nests inside a caller's transaction that includes `meta`.
 */
export function saveSettings(d: KotobaDB, patch: SettingsPatch): Promise<Settings> {
  return d.transaction('rw', d.meta, async () => {
    const current = await getSettings(d)
    const next = { ...current, ...(typeof patch === 'function' ? patch(current) : patch) }
    await setMeta(d, 'settings', next)
    return next
  })
}
