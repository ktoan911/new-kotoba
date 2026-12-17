import { getDb } from '../../db/db'
import { getSettings, setMeta } from '../../db/settings'
import { setStarredOnly } from '../../db/starred'
import type { Deck } from '../../db/types'
import { useLiveQuery, useNow } from '../../hooks/useLiveQuery'
import { formatDate } from '../../lib/format'
import { dayKey, reminderAt } from '../../lib/srs/day'
import Banner from '../../ui/Banner'
import Button from '../../ui/Button'
import { toast } from '../../ui/toast-store'

const REMINDER_DISMISSED = 'reminderDismissed'

interface BannerState {
  dayStartsAt: number
  reminderTime: string
  /** Study day (`dayKey`) on which the reminder was dismissed. */
  dismissedDay?: unknown
  /** Decks in "Chỉ học từ gắn sao" now. */
  starredOnly: Deck[]
}

async function bannerState(): Promise<BannerState> {
  const d = getDb()
  const now = Date.now()
  // Every read starts before the first await: Dexie's live query does not observe `meta` reads made
  // after awaiting `getSettings`, so dismissing the reminder would not hide it.
  const [s, dismissed, decks] = await Promise.all([
    getSettings(d),
    d.meta.get(REMINDER_DISMISSED),
    d.decks.toArray(),
  ])
  return {
    dayStartsAt: s.dayStartsAt,
    reminderTime: s.reminderTime,
    dismissedDay: dismissed?.value,
    starredOnly: decks
      .filter((x) => x.starredOnlyUntil !== undefined && x.starredOnlyUntil > now)
      .sort((a, b) => a.name.localeCompare(b.name, 'vi')),
  }
}

/**
 * Only the current study scope and the dismissible reminder stay above the card.
 * `onScopeChange` rebuilds the queue when a deck leaves "Chỉ học từ gắn sao".
 */
export default function StudyBanners({ cardsLeft, onScopeChange }: { cardsLeft: number; onScopeChange?: () => void }) {
  const state = useLiveQuery(bannerState, [])
  // The reminder appears when its time passes while the app sits open, not only on the next DB change.
  const now = useNow()
  if (!state) return null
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

  const studyAll = (deck: Deck) => {
    setStarredOnly(getDb(), deck.id, null).then(
      () => {
        onScopeChange?.()
        toast.show({ message: `Tập "${deck.name}" học lại mọi từ` })
      },
      () => toast.show({ message: 'Không lưu được thay đổi. Hãy thử lại.' }),
    )
  }

  return (
    <>
      {state.starredOnly.map((deck) => (
        <Banner
          key={deck.id}
          actions={
            <Button variant="ghost" onClick={() => studyAll(deck)}>
              Học lại mọi từ
            </Button>
          }
        >
          Tập "{deck.name}" chỉ học từ gắn sao đến hết ngày {formatDate(deck.starredOnlyUntil! - 1)}.
        </Banner>
      ))}
      {reminderDay !== undefined && (
        <Banner onDismiss={dismissReminder}>Đến giờ học rồi! Hôm nay còn {cardsLeft} thẻ.</Banner>
      )}
    </>
  )
}
