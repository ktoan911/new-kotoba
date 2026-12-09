import { getDb } from '../../db/db'
import { needsBackupReminder } from '../../db/backup'
import { getSettings, setMeta } from '../../db/settings'
import { useLiveQuery } from '../../hooks/useLiveQuery'
import { forecast, overloadWarning } from '../../lib/stats'
import { dayKey } from '../../lib/srs/day'
import Banner from '../../ui/Banner'
import { LinkButton } from '../../ui/Button'
import { toast } from '../../ui/toast-store'

const REMINDER_DISMISSED = 'reminderDismissed'

interface BannerState {
  overload: boolean
  /** Day key to store when the study reminder is dismissed; undefined = no reminder now. */
  reminderDay?: string
  backup: boolean
}

/** Minutes since local midnight of a "HH:MM" string; NaN when malformed. */
function minutesOf(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}

async function bannerState(hasCardsLeft: boolean): Promise<BannerState> {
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
  const today = dayKey(now, s.dayStartsAt)
  const clock = new Date(now)
  const pastReminder = clock.getHours() * 60 + clock.getMinutes() >= minutesOf(s.reminderTime)
  return {
    overload: overloadWarning(forecast(reviewCards, now, 7, s.dayStartsAt)),
    reminderDay: hasCardsLeft && pastReminder && dismissed?.value !== today ? today : undefined,
    backup: needsBackupReminder(lastBackup?.value as number | undefined, noteCount > 0, now),
  }
}

/** Overload warning, study reminder (dismissable for the day) and backup reminder (TK §7.6, §10). */
export default function StudyBanners({ cardsLeft }: { cardsLeft: number }) {
  const hasCardsLeft = cardsLeft > 0
  const state = useLiveQuery(() => bannerState(hasCardsLeft), [hasCardsLeft])
  if (!state) return null
  const { reminderDay } = state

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
