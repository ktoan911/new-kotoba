import { useEffect, useId, useState, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import type { Settings } from '../../db/types'
import { useSettings } from '../../hooks/useLiveQuery'
import Button, { LinkButton } from '../../ui/Button'
import Icon, { type IconName } from '../../ui/icons'
import BackupSection from './BackupSection'
import DangerZone from './DangerZone'
import ReminderSection from './ReminderSection'
import AccountSection from './AccountSection'
import AiSection from './AiSection'
import HubKeySection from './HubKeySection'
import { NumberField, RangeField, saveSetting, StepsField } from './SettingFields'
import './settings.css'

const THEMES: { value: Settings['theme']; label: string }[] = [
  { value: 'auto', label: 'Theo hệ thống' },
  { value: 'light', label: 'Sáng' },
  { value: 'dark', label: 'Tối' },
]

const HOURS = Array.from({ length: 24 }, (_, h) => h)

interface SectionProps {
  title: string
  icon: IconName
  anchor?: string
  danger?: boolean
  children: ReactNode
}

/** A settings group: a card with an icon, a title and the group's fields. */
function Section({ title, icon, anchor, danger, children }: SectionProps) {
  const generatedId = useId()
  const id = anchor ?? generatedId
  return (
    <section className={danger ? 'settings-section settings-danger' : 'settings-section'} aria-labelledby={id}>
      <h2 className="section-title settings-heading" id={id} tabIndex={anchor ? -1 : undefined}>
        <span className="section-icon">
          <Icon name={icon} />
        </span>
        {title}
      </h2>
      {children}
    </section>
  )
}

interface SwitchProps {
  checked: boolean
  onChange: (on: boolean) => void
  label: string
  hint?: string
  disabled?: boolean
}

/** An on/off setting: the label (and a hint) on the left, a switch on the right. */
function Switch({ checked, onChange, label, hint, disabled }: SwitchProps) {
  const hintId = useId()
  return (
    <label className="switch-row">
      <span className="switch-text">
        <span className="switch-label">{label}</span>
        {hint && (
          <span className="switch-hint" id={hintId}>
            {hint}
          </span>
        )}
      </span>
      <input
        type="checkbox"
        role="switch"
        className="switch"
        checked={checked}
        disabled={disabled}
        aria-describedby={hint ? hintId : undefined}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  )
}

/** A row that opens another screen (Nhập thẻ, Giới thiệu). */
function LinkRow({ to, icon, title, hint }: { to: string; icon: IconName; title: string; hint: string }) {
  return (
    <Link className="settings-link" to={to}>
      <span className="section-icon">
        <Icon name={icon} />
      </span>
      <span className="settings-link-text">
        <span className="settings-link-title">{title}</span>
        <span className="settings-link-hint">{hint}</span>
      </span>
      <Icon name="next" className="settings-link-chevron" />
    </Link>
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
  const { hash } = useLocation()
  const loaded = !!s

  // HashRouter cannot scroll to the inner fragment until the settings have loaded.
  useEffect(() => {
    if (!loaded || (hash !== '#review' && hash !== '#backup')) return
    const heading = document.getElementById(hash.slice(1))
    heading?.focus({ preventScroll: true })
    heading?.scrollIntoView?.({ block: 'start' })
  }, [hash, loaded])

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
      <header className="page-head">
        <div className="page-head-text">
          <h1 className="page-title">Cài đặt</h1>
          <p className="page-sub">Mọi thay đổi được lưu ngay.</p>
        </div>
        <div className="page-head-actions">
          <LinkButton className="btn-sm" to="/stats">
            <Icon name="stats" />
            Thống kê
          </LinkButton>
          <LinkButton className="btn-sm" to="/bao-cao-tuan">
            <Icon name="calendar" />
            Báo cáo tuần
          </LinkButton>
        </div>
      </header>

      <Section title="Lịch ôn" icon="calendar" anchor="review">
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
        <div className="settings-grid">
          <NumberField field="newPerDay" label="Từ mới mỗi ngày" value={s.newPerDay} min={0} max={200} />
          <NumberField
            field="maxReviewsPerDay"
            label="Lượt ôn tối đa mỗi ngày"
            value={s.maxReviewsPerDay}
            min={0}
            max={9999}
          />
          <StepsField field="learningSteps" label="Bước học thẻ mới" value={s.learningSteps} />
          <StepsField field="relearningSteps" label="Bước học lại khi quên" value={s.relearningSteps} />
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
          <NumberField
            field="minDailyGoal"
            label="Mục tiêu tối thiểu mỗi ngày (thẻ)"
            value={s.minDailyGoal}
            min={1}
            max={1000}
            hint="Học đủ số thẻ này trong ngày là giữ được chuỗi ngày."
          />
        </div>
        <Switch
          label="Độ lệch ngẫu nhiên (fuzz)"
          hint="Rải đều thẻ ôn, tránh dồn vào một ngày."
          checked={s.enableFuzz}
          onChange={(on) => void saveSetting({ enableFuzz: on })}
        />
      </Section>

      <Section title="Thẻ học" icon="flip">
        <Switch
          label="Hiện mặt sau trước"
          hint="Thẻ mở ra ở mặt sau; lật để xem mặt trước. Lịch ôn không đổi."
          checked={s.showBackFirst}
          onChange={(on) => void saveSetting({ showBackFirst: on })}
        />
        <Switch
          label="Trộn thứ tự thẻ ôn"
          hint="Thẻ ôn trong ngày ra theo thứ tự xáo trộn (giữ nguyên suốt ngày), không theo ngày đến hạn. Từ mới vẫn theo thứ tự."
          checked={s.shuffleReviews}
          onChange={(on) => void saveSetting({ shuffleReviews: on })}
        />
        <Switch
          label="Tự tạm ẩn thẻ hay quên"
          hint="Khi một thẻ bị quên đến 8 lần."
          checked={s.leechAutoSuspend}
          onChange={(on) => void saveSetting({ leechAutoSuspend: on })}
        />
      </Section>

      <Section title="Giao diện và âm thanh" icon="palette">
        <fieldset className="segmented">
          <legend className="field-label">Giao diện</legend>
          <div className="segmented-track">
            {THEMES.map((t) => (
              <label key={t.value} className="segment">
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
          </div>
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

      <Section title="Nhắc học" icon="bell">
        <ReminderSection reminderTime={s.reminderTime} notificationsEnabled={s.notificationsEnabled} />
      </Section>

      <Section title="Trợ lý AI" icon="assistant">
        <AiSection />
      </Section>

      <Section title="Tài khoản" icon="sync">
        <AccountSection />
      </Section>

      <Section title="Kết nối app quản lý" icon="assistant" anchor="hub">
        <HubKeySection />
      </Section>

      <Section title="Sao lưu và khôi phục" icon="download" anchor="backup">
        <BackupSection />
      </Section>

      <Section title="Lưu trữ trên máy" icon="storage">
        <StorageStatus />
      </Section>

      <nav className="settings-links" aria-label="Trang khác">
        <LinkRow
          to="/import"
          icon="upload"
          title="Nhập thẻ"
          hint="Từ văn bản hoặc file .txt, .csv, .tsv, hoặc bộ mẫu N5"
        />
        <LinkRow to="/about" icon="info" title="Giới thiệu" hint="Nguồn dữ liệu, giấy phép và cách app lưu dữ liệu" />
      </nav>

      <Section title="Vùng nguy hiểm" icon="trash" danger>
        <DangerZone />
      </Section>
    </div>
  )
}
