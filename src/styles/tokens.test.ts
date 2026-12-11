/// <reference types="node" />
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// Read from disk: Vitest blanks CSS modules (even `?raw`) unless CSS processing is enabled.
const SRC = `${process.cwd()}/src`
const css = readFileSync(`${SRC}/styles/tokens.css`, 'utf8')

const LIGHT = ':root'
const DARK = ":root[data-theme='dark']"
const DARK_AUTO = ":root:not([data-theme='light'])"

/** Declarations of the first rule whose selector is exactly `selector`. */
function declarations(selector: string): string[] {
  const start = css.indexOf(`${selector} {`)
  if (start < 0) throw new Error(`không thấy ${selector}`)
  const body = css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start))
  return body
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split(';')
    .map((d) => d.trim())
    .filter(Boolean)
}

/** Custom properties of a rule, as written. */
function rawVars(selector: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const decl of declarations(selector)) {
    const m = /^(--[\w-]+):\s*(.+)$/s.exec(decl)
    if (m) out[m[1]] = m[2].trim()
  }
  return out
}

/**
 * The computed custom properties of <html> in a theme. Both rules match the same element, so the dark
 * rule overrides some values and an alias declared once in :root (`var(--x)`) follows the override.
 */
function theme(dark: boolean): Record<string, string> {
  const raw = { ...rawVars(LIGHT), ...(dark ? rawVars(DARK) : {}) }
  const resolve = (v: string): string => {
    const ref = /^var\((--[\w-]+)\)$/.exec(v)
    return ref ? resolve(raw[ref[1]]) : v
  }
  return Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, resolve(v)]))
}

function luminance(hex: string): number {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) throw new Error(`không phải màu #rrggbb: ${hex}`)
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

/** A token's value, or a literal colour as written. */
const color = (t: Record<string, string>, nameOrHex: string) => (nameOrHex.startsWith('#') ? nameOrHex : t[nameOrHex])

const THEMES = [
  ['sáng', theme(false)],
  ['tối', theme(true)],
] as const

/** Text colours that may sit on any page background. */
const TEXTS = ['--color-text', '--color-text-muted', '--color-primary', '--color-link', '--color-danger', '--color-accent-strong']
const BACKGROUNDS = ['--color-bg', '--color-surface', '--color-card', '--color-surface-sunken']
/** [text, fill] pairs: labels on buttons, pills, banners and toasts. */
const FILLS: [string, string][] = [
  ['--color-on-primary', '--color-primary'],
  ['--color-on-primary', '--color-primary-hover'],
  ['--color-on-primary-soft', '--color-primary-soft'],
  ['--color-text', '--color-primary-soft'],
  ['--color-on-known', '--color-known'],
  ['--color-on-unknown', '--color-unknown'],
  ['--color-on-accent', '--color-accent'],
  ['--color-on-danger', '--color-danger-bg'],
  ['--color-text', '--color-info-bg'],
  ['--color-text', '--color-warning-bg'],
  ['--color-toast-text', '--color-toast-bg'],
  ['--color-toast-action', '--color-toast-bg'],
  // Links and buttons inside banners, helper text on tinted fills.
  ['--color-link', '--color-info-bg'],
  ['--color-link', '--color-warning-bg'],
  ['--color-primary', '--color-info-bg'],
  ['--color-primary', '--color-warning-bg'],
  ['--color-text-muted', '--color-info-bg'],
  ['--color-text-muted', '--color-warning-bg'],
  ['--color-text-muted', '--color-primary-soft'],
  // The iOS status bar text is always white.
  ['#ffffff', '--color-statusbar'],
]

describe('tokens.css', () => {
  it('theme tối chọn tay và theme tối theo hệ thống dùng cùng một bảng màu', () => {
    const manual = declarations(DARK)
    const auto = declarations(DARK_AUTO)
    expect(manual.length).toBeGreaterThan(10)
    expect(auto).toEqual(manual)
  })

  it('dùng đúng bảng màu §5.6 (sáng và tối)', () => {
    expect(theme(false)).toMatchObject({
      '--color-bg': '#f4f5fb',
      '--color-surface': '#ffffff',
      '--color-text': '#1b1d3a',
      '--color-text-muted': '#5d6078',
      '--color-primary': '#4f46e5',
      '--color-primary-hover': '#4338ca',
      '--color-accent': '#ffb020',
      '--color-known': '#0f7b3a',
      '--color-unknown': '#c8323a',
      '--color-on-primary': '#ffffff',
      '--color-on-known': '#ffffff',
      '--color-on-unknown': '#ffffff',
    })
    expect(theme(true)).toMatchObject({
      '--color-bg': '#0f1024',
      '--color-surface': '#1b1d3a',
      '--color-card': '#23264a',
      '--color-text': '#eef0ff',
      '--color-primary': '#8b8cff',
    })
  })

  it('có đủ biến cho các màn sau: bo góc, bóng, phông', () => {
    const t = theme(false)
    expect(t['--radius-card']).toBe('20px')
    for (const name of ['--radius-pill', '--shadow-card', '--shadow-raised', '--font-ui', '--font-ja']) {
      expect(t[name], name).toBeTruthy()
    }
    expect(t['--font-ui']).toMatch(/^'Be Vietnam Pro'/)
    expect(t['--font-ja']).toMatch(/^'Noto Sans JP'/)
  })

  it('mọi cặp chữ/nền đạt 4.5:1 ở cả hai theme', () => {
    for (const [name, t] of THEMES) {
      for (const text of TEXTS) {
        for (const bg of BACKGROUNDS) {
          expect(contrast(t[text], t[bg]), `${name}: ${text} trên ${bg}`).toBeGreaterThanOrEqual(4.5)
        }
      }
      for (const [text, bg] of FILLS) {
        expect(contrast(color(t, text), t[bg]), `${name}: ${text} trên ${bg}`).toBeGreaterThanOrEqual(4.5)
      }
    }
  })

  it('nút Đã thuộc/Chưa thuộc nổi rõ trên nền trang (≥ 3:1) ở cả hai theme', () => {
    for (const [name, t] of THEMES) {
      for (const fill of ['--color-known', '--color-unknown', '--color-primary']) {
        expect(contrast(t[fill], t['--color-bg']), `${name}: ${fill}`).toBeGreaterThanOrEqual(3)
      }
    }
  })

  it('biểu đồ: cột đạt 3:1 trên nền, lịch nhiệt đậm dần theo mức ở cả hai theme', () => {
    for (const [name, t] of THEMES) {
      expect(contrast(t['--chart-bar'], t['--color-surface']), `${name} cột`).toBeGreaterThanOrEqual(3)
      const steps = [0, 1, 2, 3, 4].map((i) => contrast(t[`--heat-${i}`], t['--color-surface']))
      for (let i = 1; i < steps.length; i++) expect(steps[i], `${name} mức ${i}`).toBeGreaterThan(steps[i - 1])
      expect(steps[4], `${name} mức cao nhất`).toBeGreaterThanOrEqual(3)
    }
  })

  it('mọi var(--x) không có giá trị dự phòng trong src/**/*.css đều được khai báo', () => {
    const files = (readdirSync(SRC, { recursive: true }) as string[]).filter((f) => f.endsWith('.css'))
    const sources = files.map((f) => readFileSync(join(SRC, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''))
    const declared = new Set(sources.flatMap((s) => [...s.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1])))
    const used = new Set(sources.flatMap((s) => [...s.matchAll(/var\((--[\w-]+)\)/g)].map((m) => m[1])))
    expect([...used].filter((name) => !declared.has(name))).toEqual([])
  })
})
