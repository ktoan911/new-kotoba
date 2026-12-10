import { useLayoutEffect, useRef } from 'react'
import './chart.css'

/*
 * Hand-drawn SVG charts (TK §9 "Thống kê"). Each chart is one `<svg role="img">` whose `aria-label`
 * states its numbers; `<title>` on each mark gives the same number on hover. Sizes are real pixels
 * or percentages (no viewBox scaling), so chart text never shrinks below the 13 px floor.
 */

interface BarChartProps {
  values: number[]
  /** Accessible description with the numbers. */
  label: string
  /** Text under the first, middle and last bar (any may be empty). */
  ticks: [string, string, string]
  /** Hover text of one bar. */
  barTitle: (index: number, value: number) => string
}

const BAR_AREA = 120
const TOP = 22
const TICK_ROW = 24

/** Vertical bars over time, oldest or nearest first, with the largest value written at the top. */
export function BarChart({ values, label, ticks, barTitle }: BarChartProps) {
  const max = Math.max(1, ...values)
  const n = Math.max(1, values.length)
  const baseline = TOP + BAR_AREA
  const pct = (x: number) => `${(x / n) * 100}%`
  return (
    <svg className="chart" role="img" aria-label={label} width="100%" height={baseline + TICK_ROW}>
      <text className="chart-text" x="0" y="14">
        {`tối đa ${Math.max(0, ...values)}`}
      </text>
      <line className="chart-grid" x1="0" x2="100%" y1={TOP} y2={TOP} />
      {values.map((v, i) => {
        const h = (v / max) * BAR_AREA
        return (
          <rect
            key={i}
            className="chart-bar"
            x={pct(i + 0.15)}
            width={pct(0.7)}
            y={baseline - h}
            height={h}
          >
            <title>{barTitle(i, v)}</title>
          </rect>
        )
      })}
      {/* Transparent full-height strips: a bigger hover target than a short bar. */}
      {values.map((v, i) => (
        <rect key={`hit${i}`} className="chart-hit" x={pct(i)} width={pct(1)} y={TOP} height={BAR_AREA}>
          <title>{barTitle(i, v)}</title>
        </rect>
      ))}
      <line className="chart-axis" x1="0" x2="100%" y1={baseline} y2={baseline} />
      <text className="chart-text" x="0" y={baseline + 18}>
        {ticks[0]}
      </text>
      <text className="chart-text" x="50%" y={baseline + 18} textAnchor="middle">
        {ticks[1]}
      </text>
      <text className="chart-text" x="100%" y={baseline + 18} textAnchor="end">
        {ticks[2]}
      </text>
    </svg>
  )
}

interface HBarChartProps {
  rows: { label: string; value: number }[]
  label: string
}

const ROW = 36
const LABEL_W = 116
/** Longest bar as a share of the chart width: leaves room for the label column and the count. */
const MAX_SHARE = 50

/** One horizontal bar per category, the category named on the left and its count after the bar. */
export function HBarChart({ rows, label }: HBarChartProps) {
  const max = Math.max(1, ...rows.map((r) => r.value))
  return (
    <svg className="chart chart-h" role="img" aria-label={label} width="100%" height={rows.length * ROW}>
      {rows.map((r, i) => {
        const y = i * ROW
        const share = (r.value / max) * MAX_SHARE
        return (
          <g key={r.label}>
            <title>{`${r.label}: ${r.value}`}</title>
            <text className="chart-label" x="0" y={y + ROW / 2 + 5}>
              {r.label}
            </text>
            {/* Percentages inside still refer to the whole chart width. */}
            <g transform={`translate(${LABEL_W} ${y})`}>
              <rect className="chart-bar" x="0" y="8" width={`${share}%`} height={ROW - 16} />
              <text className="chart-label" x={`${share}%`} dx="8" y={ROW / 2 + 5}>
                {r.value}
              </text>
            </g>
          </g>
        )
      })}
    </svg>
  )
}

interface HeatmapProps {
  /** Reviews per day, oldest first, keyed `YYYY-MM-DD`. */
  days: [string, number][]
  label: string
  /** Hover text of one day. */
  dayTitle: (key: string, count: number) => string
}

const CELL = 12
const PITCH = 15
const LEFT = 30
const HEAD = 20
/** Room after the last week for a month name that starts there. */
const RIGHT = 40
/** Columns a month name needs ("Thg 12" at 13 px). */
const MONTH_GAP = 4
const WEEKDAYS: [number, string][] = [
  [0, 'T2'],
  [2, 'T4'],
  [4, 'T6'],
]

/** Monday = 0 … Sunday = 6 for a `YYYY-MM-DD` key (local calendar). */
function weekday(key: string): number {
  const [y, m, d] = key.split('-').map(Number)
  return (new Date(y, m - 1, d).getDay() + 6) % 7
}

/** 0 for no reviews, then 1–4 by quarter of the busiest day. */
export function heatLevel(count: number, max: number): number {
  if (count <= 0 || max <= 0) return 0
  return Math.min(4, Math.max(1, Math.ceil((count / max) * 4)))
}

/**
 * One square per day, a column per week (Monday on top), five shades from none to the busiest day.
 * Wider than a phone: it scrolls inside its own box and opens on the most recent weeks.
 */
export function Heatmap({ days, label, dayTitle }: HeatmapProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const box = scrollRef.current
    if (box) box.scrollLeft = box.scrollWidth
  }, [])

  const max = Math.max(0, ...days.map(([, n]) => n))
  const offset = days.length > 0 ? weekday(days[0][0]) : 0
  const weeks = Math.ceil((days.length + offset) / 7)
  // A month is named above the week holding its 1st; the partial first month only when there is room.
  const months: { col: number; text: string }[] = []
  days.forEach(([key], i) => {
    const [, m, d] = key.split('-').map(Number)
    if (d === 1) months.push({ col: Math.floor((i + offset) / 7), text: `Thg ${m}` })
  })
  if (days.length > 0 && (months.length === 0 || months[0].col >= MONTH_GAP)) {
    months.unshift({ col: 0, text: `Thg ${Number(days[0][0].split('-')[1])}` })
  }

  return (
    <div className="heatmap">
      {/* Focusable so the keyboard can scroll it too. */}
      <div className="heatmap-scroll" ref={scrollRef} tabIndex={0} role="group" aria-label="Cuộn ngang để xem cả năm">
        <svg
          className="chart"
          role="img"
          aria-label={label}
          width={LEFT + weeks * PITCH + RIGHT}
          height={HEAD + 7 * PITCH}
        >
          {months.map((m) => (
            <text key={m.col} className="chart-text" x={LEFT + m.col * PITCH} y="14">
              {m.text}
            </text>
          ))}
          {WEEKDAYS.map(([row, text]) => (
            <text key={row} className="chart-text" x="0" y={HEAD + row * PITCH + CELL - 1}>
              {text}
            </text>
          ))}
          {days.map(([key, n], i) => (
            <rect
              key={key}
              className={`heat heat-${heatLevel(n, max)}`}
              x={LEFT + Math.floor((i + offset) / 7) * PITCH}
              y={HEAD + ((i + offset) % 7) * PITCH}
              width={CELL}
              height={CELL}
              rx="2"
            >
              <title>{dayTitle(key, n)}</title>
            </rect>
          ))}
        </svg>
      </div>
      <p className="heatmap-legend" aria-hidden="true">
        Ít
        {[0, 1, 2, 3, 4].map((l) => (
          <span key={l} className={`heatmap-swatch heat-${l}`} />
        ))}
        Nhiều
      </p>
    </div>
  )
}
