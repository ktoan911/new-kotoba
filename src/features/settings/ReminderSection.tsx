import { useState } from 'react'
import { getDb, type KotobaDB } from '../../db/db'
import { downloadText } from '../../lib/download'
import { buildReminderIcs, reminderStartDate } from '../../lib/ics'
import { newId } from '../../lib/ids'
import Button from '../../ui/Button'
import Icon from '../../ui/icons'
import { toast } from '../../ui/toast-store'
import { saveSetting, useDraftField, type Parsed } from './SettingFields'

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/
const UID_KEY = 'reminderUid'
const ICS_NAME = 'kotoba-nhac-hoc.ics'

const parseTime = (t: string): Parsed<string> => (TIME_RE.test(t) ? { value: t } : { error: 'Chọn giờ nhắc' })

/** The calendar event's UID, made once per device and kept in meta, so a new file updates the old event. */
function deviceUid(d: KotobaDB): Promise<string> {
  return d.transaction('rw', d.meta, async () => {
    const have = (await d.meta.get(UID_KEY))?.value
    if (typeof have === 'string') return have
    const uid = `${newId()}@kotoba`
    await d.meta.put({ key: UID_KEY, value: uid })
    return uid
  })
}

type Permission = NotificationPermission | 'unsupported'

interface ReminderSectionProps {
  reminderTime: string
  notificationsEnabled: boolean
}

/** Nhắc học (TK §10): the time, a daily .ics event for any calendar, and local notifications. */
export default function ReminderSection({ reminderTime, notificationsEnabled }: ReminderSectionProps) {
  const { text, error, change, flush } = useDraftField({
    value: reminderTime,
    toText: (v) => v,
    parse: parseTime,
    save: (v) => saveSetting({ reminderTime: v }),
  })
  const [permission, setPermission] = useState<Permission>(() =>
    typeof Notification === 'undefined' ? 'unsupported' : Notification.permission,
  )

  const downloadIcs = async () => {
    flush()
    const time = TIME_RE.test(text) ? text : reminderTime
    try {
      const uid = await deviceUid(getDb())
      const now = Date.now()
      const ics = buildReminderIcs({
        time,
        startDate: reminderStartDate(now, time),
        uid,
        summary: 'Học Kotoba mỗi ngày',
        description: 'Mở Kotoba và học các thẻ đến hạn hôm nay.',
        dtstamp: new Date(now),
      })
      downloadText(ICS_NAME, ics, 'text/calendar;charset=utf-8')
    } catch {
      toast.show({ message: 'Không tạo được file nhắc học. Hãy thử lại.' })
    }
  }

  const allow = async () => {
    if (typeof Notification === 'undefined') return
    let result: NotificationPermission
    try {
      result = await Notification.requestPermission()
    } catch {
      result = 'denied'
    }
    setPermission(result)
    await saveSetting({ notificationsEnabled: result === 'granted' })
  }

  const on = notificationsEnabled && permission === 'granted'

  return (
    <>
      <div className="field">
        <label className="field-label" htmlFor="reminder-time">
          Giờ nhắc học
        </label>
        <input
          id="reminder-time"
          className="input input-short"
          type="time"
          value={text}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? 'reminder-time-error' : undefined}
          onChange={(e) => change(e.target.value)}
          onBlur={flush}
        />
        {error && (
          <p className="form-error" id="reminder-time-error" role="alert">
            {error}
          </p>
        )}
      </div>
      <p className="field-hint">
        File .ics tạo một sự kiện lặp lại mỗi ngày, có báo thức, để thêm vào Lịch Google, Lịch iPhone hoặc Outlook.
        Đây là cách nhắc chắc chắn nhất, kể cả khi không mở app.
      </p>
      <div className="settings-actions">
        <Button onClick={downloadIcs}>
          <Icon name="calendar" />
          Tải file nhắc học (.ics)
        </Button>
      </div>

      <h3 className="settings-subheading">Thông báo trên máy</h3>
      <p className="field-hint">
        Trình duyệt chỉ báo khi app đang mở (app đã cài vào màn hình chính, đã qua giờ nhắc mà còn thẻ); không có
        thông báo khi app đóng. Muốn được nhắc đều đặn, hãy dùng file .ics ở trên.
      </p>
      <p className="field-hint">
        Trên iPhone, thông báo chỉ hoạt động sau khi đã thêm Kotoba vào Màn hình chính (Safari → Chia sẻ → Thêm vào
        Màn hình chính), với iOS 16.4 trở lên.
      </p>
      {permission === 'unsupported' ? (
        <p className="settings-status">Trình duyệt này không hỗ trợ thông báo.</p>
      ) : on ? (
        <>
          <p className="settings-status">Đã bật thông báo.</p>
          <div className="settings-actions">
            <Button onClick={() => void saveSetting({ notificationsEnabled: false })}>Tắt thông báo</Button>
          </div>
        </>
      ) : permission === 'denied' ? (
        <p className="settings-status">
          Trình duyệt đang chặn thông báo của trang này. Hãy cho phép trong phần cài đặt trang của trình duyệt.
        </p>
      ) : (
        <div className="settings-actions">
          <Button onClick={allow}>Cho phép thông báo</Button>
        </div>
      )}
    </>
  )
}
