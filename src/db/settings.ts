import type { KotobaDB } from './db'
import type { CardKind, Settings } from './types'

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

const CARD_KINDS: ReadonlySet<string> = new Set<CardKind>(['recognize', 'recall', 'reading', 'cloze', 'listen', 'kanjiReadings'])

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isStringArray = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string')
const oneOf =
  <T extends string>(...values: T[]) =>
  (v: unknown): v is T =>
    values.includes(v as T)

/** What a stored value must look like for each field; anything else falls back to the default. */
const FIELD_CHECKS: { [K in keyof Settings]: (v: unknown) => boolean } = {
  newPerDay: (v) => isNumber(v) && v >= 0,
  maxReviewsPerDay: (v) => isNumber(v) && v >= 0,
  desiredRetention: (v) => isNumber(v) && v > 0 && v < 1,
  learningSteps: isStringArray,
  relearningSteps: isStringArray,
  dayStartsAt: (v) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 23,
  enabledKinds: (v) => isStringArray(v) && v.length > 0 && v.every((k) => CARD_KINDS.has(k)),
  reminderTime: (v) => typeof v === 'string' && /^\d{2}:\d{2}$/.test(v),
  autoPlayAudio: (v) => typeof v === 'boolean',
  showHanviet: (v) => typeof v === 'boolean',
  furiganaMode: oneOf('auto', 'always', 'never'),
  minDailyGoal: (v) => isNumber(v) && v >= 0,
  streakFreezesPerWeek: (v) => isNumber(v) && v >= 0,
  theme: oneOf('auto', 'light', 'dark'),
  maximumInterval: (v) => isNumber(v) && v >= 1,
  enableFuzz: (v) => typeof v === 'boolean',
  speechRate: (v) => isNumber(v) && v > 0,
  leechAutoSuspend: (v) => typeof v === 'boolean',
  studyMode: oneOf('flip', 'type'),
  cardDirection: oneOf('ja-vi', 'vi-ja', 'mixed'),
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
