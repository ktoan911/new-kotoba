import { useId, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { needsBackupReminder } from '../../db/backup'
import { getDb } from '../../db/db'
import { getMeta } from '../../db/settings'
import { useLiveQuery, useNow } from '../../hooks/useLiveQuery'
import { dayStart } from '../../lib/srs/day'
import { forecast, overloadWarning } from '../../lib/stats'
import { ANNOUNCE_MS, latestReportWeek, reportReadyAt, shiftWeek, WEEKLY_SEEN_KEY, weekKey } from '../../lib/weekly'
import Dialog from '../../ui/Dialog'
import Icon, { type IconName } from '../../ui/icons'

interface NoticeProps {
  title: string
  icon: IconName
  to: string
  children: ReactNode
}

function Notice({ title, icon, to, children }: NoticeProps) {
  const id = useId()
  return (
    <Link className="study-notice" to={to} aria-labelledby={id} aria-describedby={`${id}-detail`}>
      <span className="section-icon"><Icon name={icon} /></span>
      <span>
        <strong id={id}>{title}</strong>
        <span className="study-notice-detail" id={`${id}-detail`}>{children}</span>
      </span>
      <Icon name="next" />
    </Link>
  )
}

/** The badge counts current reminders, independent of browser notification permissions. */
export default function StudyNotifications({ dayStartsAt, hasData }: { dayStartsAt: number; hasData: boolean }) {
  const [open, setOpen] = useState(false)
  const now = useNow()
  const start = dayStart(now, dayStartsAt)
  const peak = useLiveQuery(async () => {
    const cards = await getDb().cards.where('fsrs.state').equals(2).toArray()
    const days = forecast(cards, start, 7, dayStartsAt)
    return overloadWarning(days) ? Math.max(...days) : 0
  }, [start, dayStartsAt])
  const lastBackup = useLiveQuery(() => getMeta<number>(getDb(), 'lastBackupAt').then((value) => value ?? null), [])
  // Báo cáo tuần: from Sunday 18:00 for three days, until opened, when the week had any answer.
  const week = latestReportWeek(now, dayStartsAt)
  const announce = now >= reportReadyAt(week) && now < reportReadyAt(week) + ANNOUNCE_MS
  const weekly = useLiveQuery(async () => {
    if (!announce) return false
    const d = getDb()
    const seen = await getMeta<string>(d, WEEKLY_SEEN_KEY)
    if (seen === weekKey(week, dayStartsAt)) return false
    return (await d.reviewLogs.where('reviewedAt').between(week, shiftWeek(week, 1, dayStartsAt), true, false).count()) > 0
  }, [announce, week, dayStartsAt])
  const backup = lastBackup !== undefined && needsBackupReminder(lastBackup ?? undefined, hasData, now)
  const count = Number(!!peak) + Number(backup) + Number(!!weekly)
  const loading = peak === undefined || lastBackup === undefined || weekly === undefined

  return (
    <>
      <button
        type="button"
        className="icon-btn study-bell"
        aria-label="Thông báo"
        aria-description={loading ? undefined : `${count} thông báo`}
        aria-haspopup="dialog"
        aria-expanded={open}
        title="Thông báo"
        onClick={() => setOpen(true)}
      >
        <Icon name="bell" />
        {count > 0 && <span className="study-bell-count" aria-hidden="true">{count}</span>}
      </button>
      <Dialog open={open} title="Thông báo" onClose={() => setOpen(false)}>
        {loading ? (
          <p className="loading" role="status">Đang tải…</p>
        ) : count === 0 ? (
          <p className="study-notices-empty">Bạn không có thông báo nào.</p>
        ) : (
          <>
            {weekly && (
              <Notice title="Báo cáo tuần" icon="stats" to="/bao-cao-tuan">
                Báo cáo tuần đã có: xem tuần qua bạn học được gì.
              </Notice>
            )}
            {peak > 0 && (
              <Notice title="Chỉnh số từ mới" icon="calendar" to="/settings#review">
                Sắp có ngày dồn tới {peak} thẻ ôn. Bạn có thể giảm số từ mới mỗi ngày trong vài hôm tới.
              </Notice>
            )}
            {backup && (
              <Notice title="Sao lưu" icon="download" to="/settings#backup">
                {lastBackup === null ? 'Bạn chưa sao lưu dữ liệu.' : 'Đã lâu chưa sao lưu dữ liệu.'}{' '}
                Hãy tạo bản sao để giữ tiến độ học.
              </Notice>
            )}
          </>
        )}
      </Dialog>
    </>
  )
}
