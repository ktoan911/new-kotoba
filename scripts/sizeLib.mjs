// Pure parts of the JS size budget (TK §11), kept apart from size.mjs so Vitest can test them.
import { gzipSync } from 'node:zlib'

/** First-load JS budget: 1 MiB gzip (§2). At or above it fails. */
export const BUDGET_BYTES = 1024 * 1024

const attr = (tag, name) => tag.match(new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`, 'i'))?.[1]

/** Path relative to dist, without `./`, a leading `/` or a query. */
const distPath = (url) => url.replace(/[?#].*$/, '').replace(/^\.?\//, '')

/**
 * JS files `index.html` loads at start: `<script type="module" src>` and `<link rel="modulepreload" href>`,
 * in document order, each once.
 * @param {string} html
 * @returns {string[]}
 */
export function entryAssets(html) {
  const files = []
  for (const [tag] of html.matchAll(/<(?:script|link)\b[^>]*>/gi)) {
    const isScript = /^<script/i.test(tag)
    const url = isScript
      ? attr(tag, 'type') === 'module' && attr(tag, 'src')
      : attr(tag, 'rel') === 'modulepreload' && attr(tag, 'href')
    if (url && !files.includes(distPath(url))) files.push(distPath(url))
  }
  return files
}

/** @param {Uint8Array} buf */
export function gzipSize(buf) {
  return gzipSync(buf, { level: 9 }).length
}

/**
 * @param {string[]} files paths relative to dist
 * @param {(file: string) => Uint8Array} read
 * @param {(buf: Uint8Array) => number} [size]
 */
export function measure(files, read, size = gzipSize) {
  const measured = files.map((file) => ({ file, gzipBytes: size(read(file)) }))
  const totalBytes = measured.reduce((sum, f) => sum + f.gzipBytes, 0)
  return { files: measured, totalBytes, ok: totalBytes < BUDGET_BYTES }
}

/** @param {number} bytes */
export function formatKB(bytes) {
  return `${(bytes / 1024).toFixed(1)} KB`
}
