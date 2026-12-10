import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDb, setDb, type KotobaDB } from '../db/db'
import { addNote } from '../db/notes'
import { getMeta, saveSettings, setMeta } from '../db/settings'
import { loadQueue } from '../db/study'
import { newId } from '../lib/ids'
import { LAST_NOTIFIED_KEY, notifyIfDue, shouldNotifyOnOpen } from './notify'

vi.mock('../db/study', async (importOriginal) => {
  const mod = await importOriginal<typeof import('../db/study')>()
  return { ...mod, loadQueue: vi.fn(mod.loadQueue) }
})

// TZ=Asia/Ho_Chi_Minh (test script): local times below are Vietnam time.
const at = (y: number, mo: number, d: number, h: number, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime()

const base = {
  now: at(2026, 12, 10, 20, 30),
  reminderTime: '20:00',
  dueCount: 12,
  standalone: true,
  permission: 'granted' as NotificationPermission,
  enabled: true,
  lastNotifiedDay: '2026-12-09',
  dayStartsAt: 4,
}

describe('shouldNotifyOnOpen', () => {
  it('notifies when installed, past the reminder time, cards left and not yet notified today', () => {
    expect(shouldNotifyOnOpen(base)).toBe(true)
    expect(shouldNotifyOnOpen({ ...base, lastNotifiedDay: undefined })).toBe(true)
    expect(shouldNotifyOnOpen({ ...base, now: at(2026, 12, 10, 20, 0) })).toBe(true)
  })

  it('does not notify outside the installed app', () => {
    expect(shouldNotifyOnOpen({ ...base, standalone: false })).toBe(false)
  })

  it('does not notify before the reminder time', () => {
    expect(shouldNotifyOnOpen({ ...base, now: at(2026, 12, 10, 19, 59) })).toBe(false)
  })

  it('after midnight but before the day starts, the reminder of the study day has passed', () => {
    expect(shouldNotifyOnOpen({ ...base, now: at(2026, 12, 11, 1, 30), lastNotifiedDay: '2026-12-09' })).toBe(true)
    expect(shouldNotifyOnOpen({ ...base, now: at(2026, 12, 11, 1, 30), lastNotifiedDay: '2026-12-10' })).toBe(false)
    // At 04:00 a new study day starts and its reminder is at 20:00.
    expect(shouldNotifyOnOpen({ ...base, now: at(2026, 12, 11, 4, 30), lastNotifiedDay: '2026-12-10' })).toBe(false)
  })

  it('does not notify when no cards are left', () => {
    expect(shouldNotifyOnOpen({ ...base, dueCount: 0 })).toBe(false)
  })

  it('does not notify twice in one study day', () => {
    expect(shouldNotifyOnOpen({ ...base, lastNotifiedDay: '2026-12-10' })).toBe(false)
    // 23:30 still belongs to the study day of 10/12 (the day starts at 4:00).
    expect(shouldNotifyOnOpen({ ...base, now: at(2026, 12, 10, 23, 30), lastNotifiedDay: '2026-12-10' })).toBe(false)
  })

  it('does not notify without permission or when turned off', () => {
    expect(shouldNotifyOnOpen({ ...base, permission: 'denied' })).toBe(false)
    expect(shouldNotifyOnOpen({ ...base, permission: 'default' })).toBe(false)
    expect(shouldNotifyOnOpen({ ...base, enabled: false })).toBe(false)
  })
})

describe('notifyIfDue', () => {
  let d: KotobaDB
  let permission: NotificationPermission
  let standalone: boolean
  const showNotification = vi.fn<ServiceWorkerRegistration['showNotification']>()

  const word = (w: string) => ({ word: w, reading: w, meaning: `nghĩa ${w}`, tags: [], examples: [] })

  beforeEach(async () => {
    d = createDb(`t-${newId()}`)
    setDb(d)
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(at(2026, 12, 10, 20, 30))
    permission = 'granted'
    standalone = true
    showNotification.mockReset().mockResolvedValue(undefined)
    vi.mocked(loadQueue).mockClear()
    vi.stubGlobal('Notification', {
      get permission() {
        return permission
      },
    })
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === '(display-mode: standalone)' && standalone }))
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { ready: Promise.resolve({ showNotification }) },
    })
    await d.decks.add({ id: 'a', name: 'a', archived: false, createdAt: 0 })
    await addNote(d, 'a', word('ねこ'))
    await addNote(d, 'a', word('いぬ'))
    await saveSettings(d, { notificationsEnabled: true })
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    delete (navigator as { serviceWorker?: unknown }).serviceWorker
  })

  it('shows the cards left today once per study day', async () => {
    await notifyIfDue()
    expect(showNotification).toHaveBeenCalledExactlyOnceWith('Kotoba mỗi ngày', {
      body: 'Bạn còn 2 thẻ cần học hôm nay',
    })
    expect(await getMeta(d, LAST_NOTIFIED_KEY)).toBe('2026-12-10')

    await notifyIfDue()
    expect(showNotification).toHaveBeenCalledTimes(1)
  })

  it('notifies once when app start and a visibility change overlap', async () => {
    await Promise.all([notifyIfDue(), notifyIfDue()])
    expect(showNotification).toHaveBeenCalledTimes(1)
  })

  it('stays silent when permission was revoked after turning notifications on', async () => {
    permission = 'denied'
    await notifyIfDue()
    expect(showNotification).not.toHaveBeenCalled()
    expect(await getMeta(d, LAST_NOTIFIED_KEY)).toBeUndefined()
  })

  it('stays silent in a browser tab and when turned off', async () => {
    standalone = false
    await notifyIfDue()
    standalone = true
    await saveSettings(d, { notificationsEnabled: false })
    await notifyIfDue()
    expect(showNotification).not.toHaveBeenCalled()
  })

  it('does nothing where notifications are not supported', async () => {
    vi.stubGlobal('Notification', undefined)
    await expect(notifyIfDue()).resolves.toBeUndefined()
    expect(showNotification).not.toHaveBeenCalled()
  })

  it('logs a failure instead of throwing, and tries again next time', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    showNotification.mockRejectedValueOnce(new TypeError('No active registration'))
    await expect(notifyIfDue()).resolves.toBeUndefined()
    expect(warn).toHaveBeenCalledOnce()
    expect(await getMeta(d, LAST_NOTIFIED_KEY)).toBeUndefined()

    await notifyIfDue()
    expect(showNotification).toHaveBeenCalledTimes(2)
  })

  it('does not count the cards when already notified today or before the reminder time', async () => {
    await setMeta(d, LAST_NOTIFIED_KEY, '2026-12-10')
    await notifyIfDue()
    await setMeta(d, LAST_NOTIFIED_KEY, '2026-12-09')
    vi.setSystemTime(at(2026, 12, 10, 19, 0))
    await notifyIfDue()
    expect(loadQueue).not.toHaveBeenCalled()
    expect(showNotification).not.toHaveBeenCalled()
  })
})
