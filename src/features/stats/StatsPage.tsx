import { useMemo, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { getDb } from '../../db/db'
import { loadStats, type StatsData } from '../../db/statsService'
import { useAiReady } from '../../ai/config'
import { useLiveQuery, useNow, useSettings } from '../../hooks/useLiveQuery'
import { formatDate, formatDuration, formatPercent } from '../../lib/format'
import { dayStart } from '../../lib/srs/day'
import { overloadWarning, STATUS_LABELS, type NoteStatus } from '../../lib/stats'
import Banner from '../../ui/Banner'
import { LinkButton } from '../../ui/Button'
import { BarChart, HBarChart, Heatmap } from '../../ui/Chart'
import EmptyState from '../../ui/EmptyState'
import Icon, { type IconName } from '../../ui/icons'
import WeakWordsSection from './WeakWordsSection'
import './stats.css'

const numberFormat = new Intl.NumberFormat('vi-VN')
const num = (n: number) => numberFormat.format(n)

/** `YYYY-MM-DD` → `dd/mm/yyyy` */
function keyDate(key: string): string {
  const [y, m, d] = key.split('-').map(Number)
  return formatDate(new Date(y, m - 1, d).getTime())
}

const dayName = (i: number) => (i === 0 ? 'hôm nay' : i === 1 ? 'ngày mai' : `${i} ngày nữa`)
const weekName = (i: number, weeks: number) => (i === weeks - 1 ? 'tuần này' : `${weeks - 1 - i} tuần trước`)

/** Everything the screen derives from one `loadStats` read: chart inputs and their spoken descriptions. */
function deriveView(s: StatsData) {
  const heatDays = [...s.heatmap.entries()]
  const studied = heatDays.filter(([, n]) => n > 0)
  const heatTotal = studied.reduce((a, [, n]) => a + n, 0)
  const busiest = studied.reduce<[string, number] | undefined>((b, e) => (!b || e[1] > b[1] ? e : b), undefined)

  const fc = s.forecast30
  const fcTotal = fc.reduce((a, b) => a + b, 0)
  const weeks = s.newPerWeek.length
  const statuses = Object.keys(STATUS_LABELS) as NoteStatus[]

  return {
    isEmpty: s.totalNotes === 0 && heatTotal === 0,
    overload: overloadWarning(fc.slice(0, 7)),
    peak7: Math.max(0, ...fc.slice(0, 7)),
    heatDays,
    heatLabel:
      `Lịch học 365 ngày: ${studied.length} ngày có học, tổng ${heatTotal} lượt` +
      (busiest ? `, nhiều nhất ${busiest[1]} lượt ngày ${keyDate(busiest[0])}.` : '.'),
    forecastLabel:
      `Dự báo thẻ cần ôn 30 ngày tới: tổng ${fcTotal} thẻ. Từng ngày từ hôm nay: ${fc.join(', ')}.`,
    distribution: statuses.map((k) => ({ label: STATUS_LABELS[k], value: s.distribution[k] })),
    distributionLabel: `Phân bố trạng thái của ${s.totalNotes} từ: ${statuses
      .map((k) => `${STATUS_LABELS[k]} ${s.distribution[k]}`)
      .join(', ')}.`,
    newWeeksLabel: `Từ mới mỗi tuần, ${weeks} tuần gần nhất (cũ trước): ${s.newPerWeek.join(', ')}.`,
    weeks,
  }
}

interface TileProps {
  label: string
  value: ReactNode
  unit?: string
  note?: string
  /** The first tile (the current streak) stands out on the brand gradient. */
  hero?: boolean
}

function Tile({ label, value, unit, note, hero }: TileProps) {
  return (
    <div className={hero ? 'stat-tile stat-tile-hero' : 'stat-tile'}>
      <dt className="stat-label">{label}</dt>
      <dd className="stat-value">
        {value}
        {unit && <span className="stat-unit"> {unit}</span>}
      </dd>
      {note && <dd className="stat-note">{note}</dd>}
    </div>
  )
}

function Section({ title, icon, children }: { title: string; icon: IconName; children: ReactNode }) {
  return (
    <section className="stats-section panel">
      <h2 className="section-title">
        <span className="section-icon">
          <Icon name={icon} />
        </span>
        {title}
      </h2>
      {children}
    </section>
  )
}

export default function StatsPage() {
  // Re-read when a new study day starts, so "Hôm nay" and the 30-day window roll over on an open page.
  const now = useNow()
  const settings = useSettings()
  const aiReady = useAiReady()
  const today = settings ? dayStart(now, settings.dayStartsAt) : 0
  const stats = useLiveQuery(() => loadStats(getDb()), [today])
  const view = useMemo(() => (stats ? deriveView(stats) : undefined), [stats])

  if (!stats || !view) {
    return (
      <div className="page">
        <h1 className="page-title">Thống kê</h1>
        <p className="loading" role="status">
          Đang tải…
        </p>
      </div>
    )
  }

  if (view.isEmpty) {
    return (
      <div className="page">
        <h1 className="page-title">Thống kê</h1>
        <EmptyState
          icon="stats"
          title="Chưa có số liệu"
          body={
            <p>
              Học thẻ đầu tiên ở "Học hôm nay" để bắt đầu chuỗi ngày; chưa có từ nào thì nhập một danh sách trước.
            </p>
          }
          actions={
            <>
              <LinkButton variant="primary" to="/">
                Học hôm nay
              </LinkButton>
              <LinkButton to="/import">Nhập từ</LinkButton>
            </>
          }
        />
      </div>
    )
  }

  return (
    <div className="page stats-page">
      <header className="page-head">
        <div className="page-head-text">
          <h1 className="page-title">Thống kê</h1>
          <p className="page-sub">Tiến độ học, lịch ôn sắp tới và những từ hay quên.</p>
        </div>
        <div className="page-head-actions">
          <LinkButton to="/bao-cao-tuan">
            <Icon name="calendar" />
            Báo cáo tuần
          </LinkButton>
          {aiReady && (
            <LinkButton to={`/tro-ly?q=${encodeURIComponent('Xem số liệu học của mình và cho mình một kế hoạch ôn ngắn cho hôm nay.')}`}>
              <Icon name="assistant" />
              Hỏi trợ lý
            </LinkButton>
          )}
        </div>
      </header>

      {view.overload && (
        <Banner tone="warning" actions={<LinkButton to="/settings">Cài đặt</LinkButton>}>
          Sắp có ngày dồn tới {view.peak7} thẻ ôn trong 7 ngày tới. Nên giảm số từ mới mỗi ngày một thời gian.
        </Banner>
      )}

      <dl className="stat-tiles">
        <Tile
          hero
          label="Chuỗi hiện tại"
          value={num(stats.streak.current)}
          unit="ngày"
          note={
            stats.reviewsToday >= stats.minDailyGoal
              ? 'Đã đạt mục tiêu hôm nay'
              : `Hôm nay ${stats.reviewsToday}/${stats.minDailyGoal} lượt · Còn ${stats.minDailyGoal - stats.reviewsToday} lượt`
          }
        />
        <Tile label="Chuỗi dài nhất" value={num(stats.streak.longest)} unit="ngày" />
        <Tile
          label="Tỉ lệ nhớ 30 ngày"
          value={stats.retention === null ? '—' : formatPercent(stats.retention)}
          note={
            stats.retention === null
              ? `chưa có lượt ôn; mục tiêu ${formatPercent(stats.desiredRetention)}`
              : `mục tiêu ${formatPercent(stats.desiredRetention)}`
          }
        />
        <Tile label="Học hôm nay" value={formatDuration(stats.studyTimeTodayMs)} />
        <Tile label="Tổng số từ" value={num(stats.totalNotes)} />
        <Tile label="Nhớ lâu" value={num(stats.matureNotes)} unit="từ" />
      </dl>

      <WeakWordsSection words={stats.weakWords} aiReady={aiReady} />

      <div className="stats-grid">
        <Section title="Dự báo 30 ngày tới" icon="calendar">
          <BarChart
            values={stats.forecast30}
            label={view.forecastLabel}
            ticks={['Hôm nay', '15 ngày nữa', '29 ngày nữa']}
            barTitle={(i, v) => `${dayName(i)}: ${v} thẻ`}
          />
        </Section>

        <Section title="Từ mới theo tuần" icon="plus">
          <BarChart
            values={stats.newPerWeek}
            label={view.newWeeksLabel}
            ticks={[`${view.weeks - 1} tuần trước`, '', 'Tuần này']}
            barTitle={(i, v) => `${weekName(i, view.weeks)}: ${v} từ mới`}
          />
        </Section>
      </div>

      <Section title="Lịch học 1 năm" icon="study">
        <Heatmap days={view.heatDays} label={view.heatLabel} dayTitle={(k, n) => `${keyDate(k)}: ${n} lượt`} />
      </Section>

      <div className="stats-grid">
        <Section title="Phân bố trạng thái" icon="stats">
          <HBarChart rows={view.distribution} label={view.distributionLabel} />
        </Section>

        <details className="stats-section panel lapse-details">
          <summary className="lapse-summary">
            <h2 className="section-title">
              <span className="section-icon">
                <Icon name="alert" />
              </span>
              Số lần quên tích lũy
            </h2>
            <span className="lapse-chevron" aria-hidden="true">
              <Icon name="next" />
            </span>
          </summary>
          {stats.topLapses.length === 0 ? (
            <p className="stats-none">Chưa có từ nào bị quên.</p>
          ) : (
            <ol className="lapse-list" aria-label="Số lần quên tích lũy">
              {stats.topLapses.map(({ note, lapses }) => (
                <li key={note.id}>
                  <Link className="lapse-link" to={`/notes/${note.id}`}>
                    <span className="lapse-word" lang="ja">
                      {note.front}
                    </span>
                    <span className="lapse-meaning">{note.back}</span>
                    <span className="chip chip-danger lapse-count">{lapses} lần quên</span>
                  </Link>
                </li>
              ))}
            </ol>
          )}
        </details>
      </div>
    </div>
  )
}
