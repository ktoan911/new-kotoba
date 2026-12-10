import { useEffect, useState, type ReactNode } from 'react'
import type { Settings } from '../../db/types'
import { useSettings } from '../../hooks/useLiveQuery'
import Button, { LinkButton } from '../../ui/Button'
import BackupSection from './BackupSection'
import DangerZone from './DangerZone'
import ReminderSection from './ReminderSection'
import { NumberField, RangeField, saveSetting, StepsField } from './SettingFields'
import './settings.css'

const THEMES: { value: Settings['theme']; label: string }[] = [
  { value: 'auto', label: 'Theo hệ thống' },
  { value: 'light', label: 'Sáng' },
  { value: 'dark', label: 'Tối' },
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

      <Section title="Thẻ học">
        <Check
          label="Hiện mặt sau trước"
          checked={s.showBackFirst}
          onChange={(on) => void saveSetting({ showBackFirst: on })}
        />
        <p className="field-hint">Thẻ mở ra ở mặt sau; lật để xem mặt trước. Lịch ôn không đổi.</p>
      </Section>

      <Section title="Thẻ hay quên">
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
      </Section>

      <Section title="Lưu trữ trên máy">
        <StorageStatus />
      </Section>

      <Section title="Nhập thẻ">
        <p>Thêm thẻ từ văn bản hoặc file .txt, .csv, .tsv (mặt trước, mặt sau), hoặc dùng bộ mẫu N5.</p>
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
