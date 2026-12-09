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
})
