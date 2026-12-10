import { getDb } from '../db/db'
import { getMeta, getSettings, setMeta } from '../db/settings'
import { loadQueue } from '../db/study'
import { dayKey } from '../lib/srs/day'
import { isStandalone } from './platform'

/** Study day (`dayKey`) of the last local notification. */
export const LAST_NOTIFIED_KEY = 'lastNotifiedDay'

/** How long to wait for an active service worker before giving up (none in dev, or still installing). */
const SW_READY_TIMEOUT_MS = 10_000

export interface NotifyOnOpenOptions {
  now: number
  /** "HH:MM", local time. */
  reminderTime: string
  dueCount: number
  /** Running as the installed app (`display-mode: standalone`). */
  standalone: boolean
  permission: NotificationPermission
  /** `settings.notificationsEnabled`. */
  enabled: boolean
  lastNotifiedDay?: string
  dayStartsAt: number
}

/** Minutes since local midnight of a "HH:MM" string; NaN when malformed (then never "past"). */
function minutesOf(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}

/** Every condition of `shouldNotifyOnOpen` except the card count, which is the costly one to compute. */
function mayNotifyNow(o: Omit<NotifyOnOpenOptions, 'dueCount'>): boolean {
  const clock = new Date(o.now)
  return (
    o.enabled &&
    o.permission === 'granted' &&
    o.standalone &&
    clock.getHours() * 60 + clock.getMinutes() >= minutesOf(o.reminderTime) &&
    o.lastNotifiedDay !== dayKey(o.now, o.dayStartsAt)
  )
}

/**
 * TK §10: notify when the installed app opens, past today's reminder time, with cards left, permission
 * granted and turned on, and not yet notified this study day.
 */
export function shouldNotifyOnOpen(o: NotifyOnOpenOptions): boolean {
  return o.dueCount > 0 && mayNotifyNow(o)
}

/** The active registration, or undefined if none becomes active soon (`ready` alone may never settle). */
async function swReady(): Promise<ServiceWorkerRegistration | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => resolve(undefined), SW_READY_TIMEOUT_MS)
  })
  try {
    return await Promise.race([navigator.serviceWorker.ready, timeout])
  } finally {
    clearTimeout(timer)
  }
}

async function run(): Promise<void> {
  if (typeof Notification === 'undefined' || !('serviceWorker' in navigator)) return
  // Read at call time: the stored `notificationsEnabled` stays true after the user revokes permission.
  const permission = Notification.permission
  const standalone = isStandalone()
  if (permission !== 'granted' || !standalone) return

  const d = getDb()
  const now = Date.now()
  const [s, lastNotifiedDay] = await Promise.all([getSettings(d), getMeta<string>(d, LAST_NOTIFIED_KEY)])
  const when = {
    now,
    reminderTime: s.reminderTime,
    standalone,
    permission,
    enabled: s.notificationsEnabled,
    lastNotifiedDay,
    dayStartsAt: s.dayStartsAt,
  }
  // Most calls (every return to the app) end here, before loading every card to count the queue.
  if (!mayNotifyNow(when)) return
  const { counts } = await loadQueue(d, { deckIds: s.selectedDeckIds, direction: s.cardDirection, now, settings: s })
  const dueCount = counts.new + counts.learning + counts.review
  if (!shouldNotifyOnOpen({ ...when, dueCount })) return

  const registration = await swReady()
  if (!registration) return
  await registration.showNotification('Kotoba mỗi ngày', { body: `Bạn còn ${dueCount} thẻ cần học hôm nay` })
  await setMeta(d, LAST_NOTIFIED_KEY, dayKey(now, s.dayStartsAt))
}

let inFlight: Promise<void> | undefined

/**
 * Shows today's "time to study" notification if `shouldNotifyOnOpen` says so (TK §10). Never throws:
 * a missing API or a failure only logs a warning. Concurrent calls share one run, so app start and a
 * quick `visibilitychange` cannot notify twice.
 */
export function notifyIfDue(): Promise<void> {
  inFlight ??= run()
    .catch((e: unknown) => console.warn('Kotoba: không gửi được thông báo nhắc học', e))
    .finally(() => {
      inFlight = undefined
    })
  return inFlight
}
