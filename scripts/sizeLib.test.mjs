// @vitest-environment node
import { gzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { BUDGET_BYTES, entryAssets, formatKB, gzipSize, measure } from './sizeLib.mjs'

const html = `<!doctype html>
<html><head>
  <script type="module" crossorigin src="./assets/index-AbC123.js"></script>
  <link rel="modulepreload" crossorigin href="./assets/react-XyZ.js">
  <link crossorigin href="/assets/router-1.js" rel="modulepreload">
  <link rel="stylesheet" crossorigin href="./assets/index-D4.css">
  <link rel="manifest" href="./manifest.webmanifest">
  <script src="./legacy.js"></script>
</head><body><script type="module" src="assets/late.js?v=2"></script></body></html>`

describe('entryAssets', () => {
  it('lists module scripts and modulepreloads, relative to dist, in document order', () => {
    expect(entryAssets(html)).toEqual([
      'assets/index-AbC123.js',
      'assets/react-XyZ.js',
      'assets/router-1.js',
      'assets/late.js',
    ])
  })

  it('lists a file once even when it is both preloaded and loaded', () => {
    const twice = '<link rel="modulepreload" href="./a.js"><script type="module" src="./a.js"></script>'
    expect(entryAssets(twice)).toEqual(['a.js'])
  })
})

describe('gzipSize', () => {
  it('is the gzip length of the bytes', () => {
    const buf = Buffer.from('kotoba '.repeat(500))
    expect(gzipSize(buf)).toBe(gzipSync(buf, { level: 9 }).length)
    expect(gzipSize(buf)).toBeLessThan(buf.length)
  })
})

describe('measure', () => {
  it('sums the gzip sizes and passes under 1 MiB', () => {
    const files = { 'a.js': Buffer.from('a'.repeat(1000)), 'b.js': Buffer.from('b'.repeat(2000)) }
    const r = measure(['a.js', 'b.js'], (f) => files[f])
    expect(r.files.map((f) => f.file)).toEqual(['a.js', 'b.js'])
    expect(r.totalBytes).toBe(gzipSize(files['a.js']) + gzipSize(files['b.js']))
    expect(r.ok).toBe(true)
  })

  it('fails at exactly 1 MiB and above', () => {
    expect(BUDGET_BYTES).toBe(1024 * 1024)
    const at = measure(['x.js'], () => Buffer.alloc(0), () => BUDGET_BYTES)
    expect(at.ok).toBe(false)
    const under = measure(['x.js'], () => Buffer.alloc(0), () => BUDGET_BYTES - 1)
    expect(under.ok).toBe(true)
  })
})

describe('formatKB', () => {
  it('prints kilobytes with one decimal', () => {
    expect(formatKB(1536)).toBe('1.5 KB')
    expect(formatKB(250 * 1024)).toBe('250.0 KB')
  })
})
