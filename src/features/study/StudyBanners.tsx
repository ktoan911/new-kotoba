import { getDb } from '../../db/db'
import { needsBackupReminder } from '../../db/backup'
import { getSettings, setMeta } from '../../db/settings'
import { useLiveQuery, useMinuteTick } from '../../hooks/useLiveQuery'
import { forecast, overloadWarning } from '../../lib/stats'
import { dayKey, reminderAt } from '../../lib/srs/day'
import Banner from '../../ui/Banner'
import { LinkButton } from '../../ui/Button'
import { toast } from '../../ui/toast-store'

const REMINDER_DISMISSED = 'reminderDismissed'

interface BannerState {
  overload: boolean
  backup: boolean
  dayStartsAt: number
  reminderTime: string
  /** Study day (`dayKey`) on which the reminder was dismissed. */
  dismissedDay?: unknown
}

async function bannerState(): Promise<BannerState> {
  const d = getDb()
  const now = Date.now()
  // Every read starts before the first await: Dexie's live query does not observe `meta` reads made
  // after awaiting `getSettings`, so dismissing the reminder would not hide it.
  const [s, reviewCards, noteCount, lastBackup, dismissed] = await Promise.all([
    getSettings(d),
    d.cards.where('fsrs.state').equals(2).toArray(),
    d.notes.count(),
    d.meta.get('lastBackupAt'),
    d.meta.get(REMINDER_DISMISSED),
  ])
  return {
    overload: overloadWarning(forecast(reviewCards, now, 7, s.dayStartsAt)),
    backup: needsBackupReminder(lastBackup?.value as number | undefined, noteCount > 0, now),
    dayStartsAt: s.dayStartsAt,
    reminderTime: s.reminderTime,
    dismissedDay: dismissed?.value,
  }
}

/** Overload warning, study reminder (dismissable for the day) and backup reminder (TK §7.6, §10). */
export default function StudyBanners({ cardsLeft }: { cardsLeft: number }) {
  const state = useLiveQuery(bannerState, [])
  // The reminder appears when its time passes while the app sits open, not only on the next DB change.
  useMinuteTick()
  if (!state) return null
  const now = Date.now()
  const today = dayKey(now, state.dayStartsAt)
  // Compared within the study day: at 01:00 it is still yesterday's study day, whose reminder has passed.
  const past = now >= reminderAt(now, state.dayStartsAt, state.reminderTime)
  const reminderDay = cardsLeft > 0 && past && state.dismissedDay !== today ? today : undefined

  const dismissReminder = () => {
    if (reminderDay === undefined) return
    setMeta(getDb(), REMINDER_DISMISSED, reminderDay).catch(() =>
      toast.show({ message: 'Không đóng được lời nhắc. Hãy thử lại.' }),
    )
  }

  return (
    <>
      {reminderDay !== undefined && (
        <Banner onDismiss={dismissReminder}>Đến giờ học rồi! Hôm nay còn {cardsLeft} thẻ.</Banner>
      )}
      {state.overload && (
        <Banner tone="warning">
          Sắp có ngày dồn nhiều thẻ ôn. Nên giảm số từ mới mỗi ngày trong vài hôm tới.
        </Banner>
      )}
      {state.backup && (
        <Banner
          actions={
            <LinkButton to="/settings" variant="ghost">
              Sao lưu
            </LinkButton>
          }
        >
          Đã lâu chưa sao lưu dữ liệu. Sao lưu để không mất tiến độ học.
        </Banner>
      )}
    </>
  )
}
