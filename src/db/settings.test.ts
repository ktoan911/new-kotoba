import { describe, expect, it } from 'vitest'
import { createDb } from './db'
import { DEFAULT_SETTINGS, getMeta, getSettings, sanitizeSettings, saveSettings, setMeta } from './settings'
import { newId } from '../lib/ids'

const fresh = () => createDb(`t-${newId()}`)

describe('settings', () => {
  it('returns defaults on an empty db', async () => {
    const d = fresh()
    const s = await getSettings(d)
    expect(s).toEqual(DEFAULT_SETTINGS)
    expect(s.newPerDay).toBe(10)
    expect(s.desiredRetention).toBe(0.9)
    expect(s.learningSteps).toEqual(['1m', '10m'])
    expect(s.relearningSteps).toEqual(['10m'])
    expect(s.maxReviewsPerDay).toBe(200)
    expect(s.maximumInterval).toBe(3650)
    expect(s.dayStartsAt).toBe(4)
    expect(s.enableFuzz).toBe(true)
    expect(s.showBackFirst).toBe(false)
    for (const k of ['enabledKinds', 'autoPlayAudio', 'showHanviet', 'furiganaMode', 'studyMode', 'cardDirection', 'streakFreezesPerWeek']) {
      expect(s).not.toHaveProperty(k)
    }
    d.close()
  })

  it('saves a patch and keeps other defaults', async () => {
    const d = fresh()
    const saved = await saveSettings(d, { newPerDay: 20 })
    expect(saved.newPerDay).toBe(20)
    const s = await getSettings(d)
    expect(s.newPerDay).toBe(20)
    expect(s.maxReviewsPerDay).toBe(200)
    d.close()
  })

  it('fills missing fields of a partial stored record', async () => {
    const d = fresh()
    await d.meta.put({ key: 'settings', value: { newPerDay: 5 } })
    const s = await getSettings(d)
    expect(s).toEqual({ ...DEFAULT_SETTINGS, newPerDay: 5 })
    d.close()
  })

  it('drops the removed phase-1 keys and a malformed showBackFirst', async () => {
    const d = fresh()
    await d.meta.put({ key: 'settings', value: { newPerDay: 5, cardDirection: 'vi-ja', studyMode: 'type', showBackFirst: 'yes' } })
    expect(await getSettings(d)).toEqual({ ...DEFAULT_SETTINGS, newPerDay: 5 })
    await saveSettings(d, { showBackFirst: true })
    expect(await getMeta(d, 'settings')).toEqual({ ...DEFAULT_SETTINGS, newPerDay: 5, showBackFirst: true })
    d.close()
  })

  it('keeps only values Cài đặt would accept (a backup or a sync cannot bring in others)', () => {
    expect(sanitizeSettings({ newPerDay: 2.5, maxReviewsPerDay: -1, desiredRetention: 0.05, maximumInterval: 1e9, minDailyGoal: 0, speechRate: 9 })).toEqual({})
    expect(sanitizeSettings({ newPerDay: 0, maxReviewsPerDay: 9999, desiredRetention: 0.97, maximumInterval: 36500, minDailyGoal: 1, speechRate: 0.5 })).toEqual({
      newPerDay: 0,
      maxReviewsPerDay: 9999,
      desiredRetention: 0.97,
      maximumInterval: 36500,
      minDailyGoal: 1,
      speechRate: 0.5,
    })
  })

  it('does not share mutable defaults between calls', async () => {
    const d = fresh()
    const s = await getSettings(d)
    s.learningSteps.push('1h')
    expect((await getSettings(d)).learningSteps).toEqual(['1m', '10m'])
    d.close()
  })

  it('getMeta/setMeta round-trip', async () => {
    const d = fresh()
    expect(await getMeta<number>(d, 'lastBackupAt')).toBeUndefined()
    await setMeta(d, 'lastBackupAt', 123)
    expect(await getMeta<number>(d, 'lastBackupAt')).toBe(123)
    d.close()
  })

  it('concurrent saves of different fields both persist', async () => {
    const d = fresh()
    await Promise.all([saveSettings(d, { newPerDay: 20 }), saveSettings(d, { enableFuzz: false })])
    const s = await getSettings(d)
    expect(s.newPerDay).toBe(20)
    expect(s.enableFuzz).toBe(false)
    d.close()
  })

  it('a function patch derives from the stored value, so concurrent ones both apply', async () => {
    const d = fresh()
    await saveSettings(d, { selectedDeckIds: ['a'] })
    await Promise.all([
      saveSettings(d, (cur) => ({ selectedDeckIds: [...cur.selectedDeckIds, 'b'] })),
      saveSettings(d, (cur) => ({ selectedDeckIds: [...cur.selectedDeckIds, 'c'] })),
    ])
    expect((await getSettings(d)).selectedDeckIds).toEqual(['a', 'b', 'c'])
    d.close()
  })
})
