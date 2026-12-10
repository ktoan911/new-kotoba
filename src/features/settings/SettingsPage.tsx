import { useEffect, useState, type ReactNode } from 'react'
import { getDb } from '../../db/db'
import { ensureCardsForEnabledKinds } from '../../db/notes'
import type { CardKind, Settings } from '../../db/types'
import { useSettings } from '../../hooks/useLiveQuery'
import Button, { LinkButton } from '../../ui/Button'
import { toast } from '../../ui/toast-store'
import BackupSection from './BackupSection'
import DangerZone from './DangerZone'
import ReminderSection from './ReminderSection'
import { NumberField, RangeField, saveSetting, StepsField } from './SettingFields'
import './settings.css'

/** The word card kinds of phase 1; at least one must stay on, or a word would have no card to study. */
const WORD_KINDS: { kind: CardKind; label: string }[] = [
  { kind: 'recognize', label: 'Nhận ra: nhìn chữ Nhật, nhớ nghĩa' },
  { kind: 'recall', label: 'Nhớ ra: nhìn nghĩa, nhớ chữ Nhật' },
]

const THEMES: { value: Settings['theme']; label: string }[] = [
  { value: 'auto', label: 'Theo hệ thống' },
  { value: 'light', label: 'Sáng' },
  { value: 'dark', label: 'Tối' },
]

const FURIGANA: { value: Settings['furiganaMode']; label: string }[] = [
  { value: 'auto', label: 'Tự động' },
  { value: 'always', label: 'Luôn hiện' },
  { value: 'never', label: 'Không hiện' },
]

const HOURS = Array.from({ length: 24 }, (_, h) => h)

function Section({ title, danger, children }: { title: string; danger?: boolean; children: ReactNode }) {
  return (
    <section className={danger ? 'settings-section settings-danger' : 'settings-section'}>
      <h2 className="settings-heading">{title}</h2>
      {children}
    </section>
  )
}

interface CheckProps {
  checked: boolean
  onChange: (on: boolean) => void
  label: string
  disabled?: boolean
}

function Check({ checked, onChange, label, disabled }: CheckProps) {
  return (
    <label className="choice">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  )
}

const WORD_KIND_IDS = WORD_KINDS.map((k) => k.kind)

/**
 * Turns one word kind on or off, computed from the stored settings (two quick clicks must not undo each
 * other). Turning off the last word kind is refused. Turning one on creates its cards for every word.
 */
async function setKind(kind: CardKind, on: boolean): Promise<void> {
  await saveSetting((current) => {
    const next = WORD_KIND_IDS.filter((k) => (k === kind ? on : current.enabledKinds.includes(k)))
    if (next.length === 0) return {}
    const others = current.enabledKinds.filter((k) => !WORD_KIND_IDS.includes(k))
    return { enabledKinds: [...next, ...others] }
  })
  if (!on) return
  try {
    await ensureCardsForEnabledKinds(getDb())
  } catch {
    toast.show({ message: 'Không tạo được thẻ cho kiểu vừa bật. Hãy thử lại.' })
  }
}

type Persisted = boolean | 'unknown'

/** `navigator.storage.persisted()` / `persist()`, when the browser has them. */
function StorageStatus() {
  const storage = typeof navigator === 'undefined' ? undefined : navigator.storage
  const [persisted, setPersisted] = useState<Persisted>()
  const [refused, setRefused] = useState(false)
  const canAsk = typeof storage?.persist === 'function'

  useEffect(() => {
    if (typeof storage?.persisted !== 'function') return
    let live = true
    storage.persisted().then(
      (p) => live && setPersisted(p),
      () => live && setPersisted('unknown'),
    )
    return () => {
      live = false
    }
  }, [storage])

  const ask = async () => {
    try {
      const ok = await storage!.persist()
      setPersisted(ok)
      setRefused(!ok)
    } catch {
      setRefused(true)
    }
  }

  if (typeof storage?.persisted !== 'function' || persisted === 'unknown') {
    return <p className="settings-status">Trình duyệt này không cho biết dữ liệu có được lưu bền không.</p>
  }
  if (persisted === undefined) return null
  if (persisted) {
    return <p className="settings-status">Đã lưu bền: trình duyệt sẽ không tự xóa dữ liệu khi máy thiếu chỗ.</p>
  }
  return (
    <>
      <p className="settings-status">
        Chưa lưu bền: khi máy thiếu dung lượng, trình duyệt có thể xóa dữ liệu. Hãy sao lưu thường xuyên.
      </p>
      {canAsk && (
        <div className="settings-actions">
          <Button onClick={ask}>Yêu cầu lưu bền</Button>
        </div>
      )}
      {refused && (
        <p className="field-hint">
          Trình duyệt chưa đồng ý. Cài app vào màn hình chính hoặc dùng app thường xuyên rồi thử lại.
        </p>
      )}
    </>
  )
}

/** Cài đặt (TK §9): every setting saves itself on change; plus storage, Nhập, backup, reminder, wipe. */
export default function SettingsPage() {
  const s = useSettings()

  if (!s) {
    return (
      <div className="page">
        <h1 className="page-title">Cài đặt</h1>
        <p className="loading" role="status">
          Đang tải…
        </p>
      </div>
    )
  }

  const kindsOn = WORD_KINDS.filter((k) => s.enabledKinds.includes(k.kind)).length

  return (
    <div className="page settings-page">
      <h1 className="page-title">Cài đặt</h1>
      <p className="settings-intro">Mọi thay đổi được lưu ngay.</p>

      <Section title="Lịch ôn">
        <RangeField
          field="desiredRetention"
          label="Tỉ lệ nhớ mong muốn"
          value={s.desiredRetention}
          min={0.8}
          max={0.97}
          step={0.01}
          digits={2}
          hint="Cao hơn = ôn nhiều hơn: thẻ quay lại sớm hơn để nhớ chắc hơn."
        />
        <StepsField field="learningSteps" label="Bước học thẻ mới" value={s.learningSteps} />
        <StepsField field="relearningSteps" label="Bước học lại khi quên" value={s.relearningSteps} />
        <NumberField field="newPerDay" label="Từ mới mỗi ngày" value={s.newPerDay} min={0} max={200} />
        <NumberField
          field="maxReviewsPerDay"
          label="Lượt ôn tối đa mỗi ngày"
          value={s.maxReviewsPerDay}
          min={0}
          max={9999}
        />
        <NumberField
          field="maximumInterval"
          label="Khoảng ôn tối đa (ngày)"
          value={s.maximumInterval}
          min={1}
          max={36500}
        />
        <div className="field">
          <label className="field-label" htmlFor="day-starts">
            Giờ sang ngày mới
          </label>
          <select
            id="day-starts"
            className="input input-short"
            value={s.dayStartsAt}
            aria-describedby="day-starts-hint"
            onChange={(e) => void saveSetting({ dayStartsAt: Number(e.target.value) })}
          >
            {HOURS.map((h) => (
              <option key={h} value={h}>{`${h}:00`}</option>
            ))}
          </select>
          <p className="field-hint" id="day-starts-hint">
            Giới hạn từ mới và lượt ôn đặt lại vào giờ này mỗi ngày.
          </p>
        </div>
        <Check
          label="Độ lệch ngẫu nhiên (fuzz): rải đều thẻ ôn, tránh dồn vào một ngày"
          checked={s.enableFuzz}
          onChange={(on) => void saveSetting({ enableFuzz: on })}
        />
        <NumberField
          field="minDailyGoal"
          label="Mục tiêu tối thiểu mỗi ngày (thẻ)"
          value={s.minDailyGoal}
          min={1}
          max={1000}
          hint="Học đủ số thẻ này trong ngày là giữ được chuỗi ngày."
        />
      </Section>

      <Section title="Kiểu thẻ">
        <fieldset className="choices">
          <legend className="field-label">Kiểu thẻ được bật</legend>
          {WORD_KINDS.map(({ kind, label }) => {
            const on = s.enabledKinds.includes(kind)
            return (
              <Check
                key={kind}
                label={label}
                checked={on}
                disabled={on && kindsOn === 1}
                onChange={(next) => void setKind(kind, next)}
              />
            )
          })}
          <p className="field-hint">Phải bật ít nhất một kiểu. Bật thêm kiểu nào thì mọi từ có thêm thẻ kiểu đó.</p>
        </fieldset>
        <Check
          label="Tự tạm ẩn thẻ hay quên (khi quên đến 8 lần)"
          checked={s.leechAutoSuspend}
          onChange={(on) => void saveSetting({ leechAutoSuspend: on })}
        />
      </Section>

      <Section title="Giao diện và âm thanh">
        <fieldset className="choices">
          <legend className="field-label">Giao diện</legend>
          {THEMES.map((t) => (
            <label key={t.value} className="choice">
              <input
                type="radio"
                name="theme"
                value={t.value}
                checked={s.theme === t.value}
                onChange={() => void saveSetting({ theme: t.value })}
              />
              {t.label}
            </label>
          ))}
        </fieldset>
        <Check
          label="Tự phát âm khi lật thẻ"
          checked={s.autoPlayAudio}
          onChange={(on) => void saveSetting({ autoPlayAudio: on })}
        />
        <RangeField
          field="speechRate"
          label="Tốc độ giọng đọc"
          value={s.speechRate}
          min={0.5}
          max={1.5}
          step={0.1}
          digits={1}
          suffix="×"
        />
        <Check
          label="Hiện âm Hán Việt"
          checked={s.showHanviet}
          onChange={(on) => void saveSetting({ showHanviet: on })}
        />
        <div className="field">
          <label className="field-label" htmlFor="furigana">
            Furigana
          </label>
          <select
            id="furigana"
            className="input input-short"
            value={s.furiganaMode}
            aria-describedby="furigana-hint"
            onChange={(e) => void saveSetting({ furiganaMode: e.target.value as Settings['furiganaMode'] })}
          >
            {FURIGANA.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>
          <p className="field-hint" id="furigana-hint">
            Được lưu lại, sẽ dùng khi thẻ có furigana ở bản sau.
          </p>
        </div>
      </Section>

      <Section title="Lưu trữ trên máy">
        <StorageStatus />
      </Section>

      <Section title="Nhập từ">
        <p>Thêm từ từ văn bản, file .txt, .csv hoặc .json, hoặc dùng bộ mẫu N5.</p>
        <LinkButton to="/import">Mở trang Nhập</LinkButton>
      </Section>

      <Section title="Sao lưu và khôi phục">
        <BackupSection />
      </Section>

      <Section title="Nhắc học">
        <ReminderSection reminderTime={s.reminderTime} notificationsEnabled={s.notificationsEnabled} />
      </Section>

      <Section title="Giới thiệu">
        <p>Nguồn dữ liệu, giấy phép và cách app lưu dữ liệu của bạn.</p>
        <LinkButton to="/about">Xem trang Giới thiệu</LinkButton>
      </Section>

      <Section title="Vùng nguy hiểm" danger>
        <DangerZone />
      </Section>
    </div>
  )
}
