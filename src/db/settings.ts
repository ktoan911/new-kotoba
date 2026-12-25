import type { KotobaDB } from './db'
import type { Settings } from './types'

export const DEFAULT_SETTINGS: Settings = {
  newPerDay: 10,
  maxReviewsPerDay: 200,
  desiredRetention: 0.9,
  learningSteps: ['1m', '10m'],
  relearningSteps: ['10m'],
  dayStartsAt: 4,
  reminderTime: '20:00',
  minDailyGoal: 5,
  theme: 'auto',
  maximumInterval: 3650,
  enableFuzz: true,
  speechRate: 1,
  leechAutoSuspend: false,
  showBackFirst: false,
  shuffleReviews: true,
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

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
/** A whole number from `min` to `max`, the range Cài đặt accepts. */
const wholeIn = (min: number, max: number) => (v: unknown) => Number.isInteger(v) && (v as number) >= min && (v as number) <= max
const numberIn = (min: number, max: number) => (v: unknown) => isNumber(v) && v >= min && v <= max
const isStringArray = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string')
const oneOf =
  <T extends string>(...values: T[]) =>
  (v: unknown): v is T =>
    values.includes(v as T)

/**
 * What a stored value must look like for each field; anything else falls back to the default. The ranges are
 * the ones Cài đặt allows, so a backup file, a sync or the Trợ lý cannot store what the screen would refuse
 * (2.5 new words a day, a 5% retention, a daily goal of 0).
 */
const FIELD_CHECKS: { [K in keyof Settings]: (v: unknown) => boolean } = {
  newPerDay: wholeIn(0, 200),
  maxReviewsPerDay: wholeIn(0, 9999),
  desiredRetention: numberIn(0.8, 0.97),
  learningSteps: isStringArray,
  relearningSteps: isStringArray,
  dayStartsAt: (v) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 23,
  reminderTime: (v) => typeof v === 'string' && /^\d{2}:\d{2}$/.test(v),
  minDailyGoal: wholeIn(1, 1000),
  theme: oneOf('auto', 'light', 'dark'),
  maximumInterval: wholeIn(1, 36500),
  enableFuzz: (v) => typeof v === 'boolean',
  speechRate: numberIn(0.5, 1.5),
  leechAutoSuspend: (v) => typeof v === 'boolean',
  showBackFirst: (v) => typeof v === 'boolean',
  shuffleReviews: (v) => typeof v === 'boolean',
  selectedDeckIds: isStringArray,
  notificationsEnabled: (v) => typeof v === 'boolean',
}

/**
 * The well-formed known fields of a stored settings value. The row comes from IndexedDB or a restored
 * backup file, so it is never trusted: a wrong type would break the queue on every load.
 */
export function sanitizeSettings(value: unknown): Partial<Settings> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return {}
  const raw = value as Record<string, unknown>
  const out: Record<string, unknown> = {}
  for (const [key, check] of Object.entries(FIELD_CHECKS)) {
    if (Object.hasOwn(raw, key) && check(raw[key])) out[key] = raw[key]
  }
  return out as Partial<Settings>
}

/** Settings from the stored `meta['settings']` value, defaults filling missing or malformed fields (a fresh copy). */
export function withDefaults(stored: unknown): Settings {
  return structuredClone({ ...DEFAULT_SETTINGS, ...sanitizeSettings(stored) })
}

export async function getSettings(d: KotobaDB): Promise<Settings> {
  return withDefaults(await getMeta<unknown>(d, 'settings'))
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
