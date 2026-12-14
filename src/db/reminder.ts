import type { KotobaDB } from './db'
import { buildReminderIcs, reminderStartDate } from '../lib/ics'
import { newId } from '../lib/ids'

/** Nhắc học's calendar file: a daily event at `time`, the same UID every time on this device. */

export const ICS_NAME = 'kotoba-nhac-hoc.ics'
const UID_KEY = 'reminderUid'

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

export async function reminderIcs(d: KotobaDB, time: string, now = Date.now()): Promise<string> {
  const uid = await deviceUid(d)
  return buildReminderIcs({
    time,
    startDate: reminderStartDate(now, time),
    uid,
    summary: 'Học Kotoba mỗi ngày',
    description: 'Mở Kotoba và học các thẻ đến hạn hôm nay.',
    dtstamp: new Date(now),
  })
}
