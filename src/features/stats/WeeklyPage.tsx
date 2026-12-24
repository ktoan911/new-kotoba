import { useEffect } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { getDb } from '../../db/db'
import { setMeta } from '../../db/settings'
import { loadWeeklyReport } from '../../db/weekly'
import { useLiveQuery, useNow, useSettings } from '../../hooks/useLiveQuery'
import { formatPercent } from '../../lib/format'
import { latestReportWeek, reportLine, reportReadyAt, shiftWeek, WEEKLY_SEEN_KEY, weekKey, weekStart, type WeekNumbers } from '../../lib/weekly'
import Button, { LinkButton } from '../../ui/Button'
import { BarChart } from '../../ui/Chart'
import Icon from '../../ui/icons'
import { toast } from '../../ui/toast-store'
import './stats.css'

const DAY_NAMES = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']

/** "21/12 – 27/12/2026" */
function weekLabel(start: number): string {
  const a = new Date(start)
  const b = new Date(a.getFullYear(), a.getMonth(), a.getDate() + 6)
  return `${a.getDate()}/${a.getMonth() + 1} – ${b.getDate()}/${b.getMonth() + 1}/${b.getFullYear()}`
}

/** "2026-12-21" → that Monday's start, or undefined. */
function parseWeek(key: string | null, dayStartsAt: number): number | undefined {
  const m = key && /^(\d{4})-(\d{2})-(\d{2})$/.exec(key)
  if (!m) return undefined
  const t = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), dayStartsAt).getTime()
  return Number.isNaN(t) ? undefined : weekStart(t, dayStartsAt)
}

function change(now: number, before: number, unit = ''): string | undefined {
  if (now === before) return before === 0 ? undefined : 'bằng tuần trước'
  const d = now - before
  return `${d > 0 ? '▲' : '▼'} ${Math.abs(d)}${unit} so với tuần trước`
}

function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="stat-tile">
      <dt className="stat-label">{label}</dt>
      <dd className="stat-value">{value}</dd>
      {note && <dd className="stat-note">{note}</dd>}
    </div>
  )
}

const pct = (n: WeekNumbers) => (n.accuracy === null ? '—' : formatPercent(n.accuracy))

/** Báo cáo tuần (`/bao-cao-tuan?tuan=YYYY-MM-DD`): one study week, Monday to Sunday, against the one before. */
export default function WeeklyPage() {
  const settings = useSettings()
  const now = useNow()
  const [params, setParams] = useSearchParams()
  const dayStartsAt = settings?.dayStartsAt ?? 4
  const latest = latestReportWeek(now, dayStartsAt)
  const current = weekStart(now, dayStartsAt)
  const start = parseWeek(params.get('tuan'), dayStartsAt) ?? latest
  const report = useLiveQuery(() => (settings ? loadWeeklyReport(getDb(), start, dayStartsAt) : undefined), [start, dayStartsAt, settings])

  const key = weekKey(start, dayStartsAt)
  const ready = now >= reportReadyAt(start)
  useEffect(() => {
    if (ready) void setMeta(getDb(), WEEKLY_SEEN_KEY, key).catch(() => {})
  }, [ready, key])

  const go = (n: number) => setParams({ tuan: weekKey(shiftWeek(start, n, dayStartsAt), dayStartsAt) }, { replace: true })
  const copy = async () => {
    if (!report) return
    const text = `Kotoba · tuần ${weekLabel(start)}: ${reportLine(report)}`
    try {
      if (navigator.share) await navigator.share({ text })
      else {
        await navigator.clipboard.writeText(text)
        toast.show({ message: 'Đã chép báo cáo' })
      }
    } catch {
      // closed the share sheet
    }
  }

  return (
    <div className="page weekly-page">
      <header className="page-head">
        <div className="page-head-text">
          <Link to="/stats" className="weekly-back">
            <Icon name="prev" size={16} /> Thống kê
          </Link>
          <h1 className="page-title">Báo cáo tuần</h1>
          <p className="page-sub">
            {weekLabel(start)}
            {start === current && !ready ? ' · tuần này, chưa hết tuần (báo cáo đủ từ 18:00 Chủ nhật)' : ''}
          </p>
        </div>
        <div className="page-head-actions">
          <Button className="btn-sm" onClick={() => go(-1)} aria-label="Tuần trước">
            <Icon name="prev" />
          </Button>
          <Button className="btn-sm" onClick={() => go(1)} disabled={start >= current} aria-label="Tuần sau">
            <Icon name="next" />
          </Button>
        </div>
      </header>

      {!report ? (
        <p className="loading" role="status">
          Đang tải…
        </p>
      ) : report.reviews === 0 ? (
        <section className="panel">
          <p>Tuần này chưa có lượt học nào.</p>
          <LinkButton variant="primary" to="/">
            Học hôm nay
          </LinkButton>
        </section>
      ) : (
        <>
          <p className="weekly-line">{reportLine(report)}</p>
          <dl className="stat-tiles">
            <Tile label="Ngày học" value={`${report.daysStudied}/7`} note={change(report.daysStudied, report.previous.daysStudied, ' ngày')} />
            <Tile label="Từ mới" value={String(report.newWords)} note={change(report.newWords, report.previous.newWords)} />
            <Tile label="Lượt ôn" value={String(report.reviews)} note={change(report.reviews, report.previous.reviews)} />
            <Tile label="Nhớ đúng" value={pct(report)} note={report.previous.accuracy === null ? undefined : `tuần trước ${pct(report.previous)}`} />
            <Tile label="Thời gian" value={`${report.minutes} phút`} note={change(report.minutes, report.previous.minutes, ' phút')} />
            <Tile label="Dùng từ khi luyện" value={String(report.usedWords)} note={`đặt câu ${report.sentenceWords} · nhập vai ${report.kaiwaWords}`} />
          </dl>

          <section className="stats-section panel">
            <h2 className="section-title">Lượt ôn mỗi ngày</h2>
            <BarChart
              values={report.perDay}
              label={`Lượt ôn từ thứ Hai đến Chủ nhật: ${report.perDay.join(', ')}`}
              ticks={['T2', 'T5', 'CN']}
              barTitle={(i, v) => `${DAY_NAMES[i]}: ${v} lượt`}
            />
            {report.roadmapDays > 0 && <p className="weekly-note">Đã xong lộ trình {report.roadmapDays} ngày.</p>}
          </section>

          {report.hard.length > 0 && (
            <section className="stats-section panel">
              <h2 className="section-title">Từ hay quên tuần này</h2>
              <ul className="weekly-words">
                {report.hard.map((w) => (
                  <li key={w.noteId}>
                    <Link to={`/notes/${w.noteId}`}>
                      <span lang="ja">{w.front.split('\n')[0]}</span> <span className="weekly-meaning">{w.back.split('\n')[0]}</span>
                    </Link>
                    <span className="weekly-count">quên {w.again} lần</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {report.newList.length > 0 && (
            <section className="stats-section panel">
              <h2 className="section-title">Từ mới đã học ({report.newWords})</h2>
              <ul className="weekly-new">
                {report.newList.map((w) => (
                  <li key={w.noteId} title={w.back}>
                    <span lang="ja">{w.front.split('\n')[0]}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className="settings-actions">
            <Button onClick={copy}>Chia sẻ / chép báo cáo</Button>
          </div>
        </>
      )}
    </div>
  )
}
