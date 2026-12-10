/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Read from disk: Vitest blanks CSS modules (even `?raw`) unless CSS processing is enabled.
const css = readFileSync(`${process.cwd()}/src/styles/tokens.css`, 'utf8')

/** Declarations of the first rule whose selector is exactly `selector`. */
function declarations(selector: string): string[] {
  const start = css.indexOf(`${selector} {`)
  if (start < 0) throw new Error(`không thấy ${selector}`)
  const body = css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start))
  return body
    .split(';')
    .map((d) => d.trim())
    .filter(Boolean)
}

/** Custom properties of a rule, with `var(--x)` resolved against `fallback` (the light theme). */
function vars(selector: string, fallback: Record<string, string> = {}): Record<string, string> {
  const out: Record<string, string> = { ...fallback }
  for (const decl of declarations(selector)) {
    const m = /(--[\w-]+):\s*(.+)$/s.exec(decl)
    if (m) out[m[1]] = m[2].trim()
  }
  const resolve = (v: string): string => {
    const ref = /^var\((--[\w-]+)\)$/.exec(v)
    return ref ? resolve(out[ref[1]]) : v
  }
  for (const k of Object.keys(out)) out[k] = resolve(out[k])
  return out
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

describe('tokens.css', () => {
  it('theme tối chọn tay và theme tối theo hệ thống dùng cùng một bảng màu', () => {
    const manual = declarations(":root[data-theme='dark']")
    const auto = declarations(":root:not([data-theme='light'])")
    expect(manual.length).toBeGreaterThan(10)
    expect(auto).toEqual(manual)
  })

  it('dùng đúng màu nhận diện §9', () => {
    for (const color of ['#17181c', '#1d2f57', '#cf3b26', '#0f131c']) expect(css).toContain(color)
  })

  it('bốn nút chấm: chữ đạt AA trên nền nút, và nút có viền nhìn thấy trên nền trang ở cả hai theme', () => {
    const light = vars(':root')
    const dark = vars(":root[data-theme='dark']", light)
    for (const [theme, t] of [['light', light], ['dark', dark]] as const) {
      for (const g of ['again', 'hard', 'good', 'easy']) {
        const bg = t[`--grade-${g}-bg`]
        const edge = g === 'hard' ? t['--grade-hard-border'] : bg
        expect(contrast(t[`--grade-${g}-fg`], bg), `${theme} ${g} chữ`).toBeGreaterThanOrEqual(4.5)
        expect(contrast(edge, t['--color-bg']), `${theme} ${g} viền`).toBeGreaterThanOrEqual(3)
        expect(contrast(edge, t['--color-surface']), `${theme} ${g} viền trên thẻ`).toBeGreaterThanOrEqual(3)
      }
    }
  })

  it('biểu đồ: cột đạt 3:1 trên nền, lịch nhiệt đậm dần theo mức ở cả hai theme', () => {
    const light = vars(':root')
    const dark = vars(":root[data-theme='dark']", light)
    for (const [theme, t] of [['light', light], ['dark', dark]] as const) {
      expect(contrast(t['--chart-bar'], t['--color-surface']), `${theme} cột`).toBeGreaterThanOrEqual(3)
      const steps = [0, 1, 2, 3, 4].map((i) => contrast(t[`--heat-${i}`], t['--color-surface']))
      for (let i = 1; i < steps.length; i++) expect(steps[i], `${theme} mức ${i}`).toBeGreaterThan(steps[i - 1])
      expect(steps[4], `${theme} mức cao nhất`).toBeGreaterThanOrEqual(3)
    }
  })
})
