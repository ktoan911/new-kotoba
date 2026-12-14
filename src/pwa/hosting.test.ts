import { describe, expect, it } from 'vitest'
import headersFile from '../../public/_headers?raw'
import vercelFile from '../../vercel.json?raw'

/** TK §11, verbatim. */
const CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; " +
  "font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; " +
  "connect-src 'self' https://fonts.googleapis.com https://fonts.gstatic.com https://*.turso.io https://api.groq.com; worker-src 'self'; " +
  "manifest-src 'self'; media-src 'self' blob:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'"

const IMMUTABLE = 'public, max-age=31536000, immutable'

/** Cloudflare/Netlify `_headers`: a path line, then indented `Name: value` lines. */
function parseHeadersFile(text: string): Map<string, Record<string, string>> {
  const rules = new Map<string, Record<string, string>>()
  let current: Record<string, string> | undefined
  for (const line of text.split('\n')) {
    if (!line.trim() || line.trim().startsWith('#')) continue
    if (!/^\s/.test(line)) {
      current = {}
      rules.set(line.trim(), current)
    } else if (current) {
      const i = line.indexOf(':')
      current[line.slice(0, i).trim()] = line.slice(i + 1).trim()
    }
  }
  return rules
}

interface VercelConfig {
  framework: string
  buildCommand: string
  outputDirectory: string
  headers: { source: string; headers: { key: string; value: string }[] }[]
}

function vercelRules(cfg: VercelConfig): Map<string, Record<string, string>> {
  return new Map(cfg.headers.map((r) => [r.source, Object.fromEntries(r.headers.map((h) => [h.key, h.value]))]))
}

const netlify = parseHeadersFile(headersFile)
const vercelCfg = JSON.parse(vercelFile) as VercelConfig
const vercel = vercelRules(vercelCfg)

describe('public/_headers (TK §11)', () => {
  it('sends the CSP on every path', () => {
    expect(netlify.get('/*')?.['Content-Security-Policy']).toBe(CSP)
  })

  it('caches hashed assets and dictionary shards for a year, never the shell or the service worker', () => {
    expect(netlify.get('/assets/*')?.['Cache-Control']).toBe(IMMUTABLE)
    expect(netlify.get('/dict/*')?.['Cache-Control']).toBe(IMMUTABLE)
    for (const path of ['/', '/index.html', '/sw.js']) expect(netlify.get(path)?.['Cache-Control']).toBe('no-cache')
  })
})

describe('vercel.json mirrors public/_headers', () => {
  it('builds the Vite app into dist', () => {
    expect(vercelCfg).toMatchObject({ framework: 'vite', buildCommand: 'npm run build', outputDirectory: 'dist' })
  })

  it('sends the same CSP on every path', () => {
    expect(vercel.get('/(.*)')?.['Content-Security-Policy']).toBe(netlify.get('/*')?.['Content-Security-Policy'])
  })

  it('has the same cache rules', () => {
    expect(vercel.get('/assets/(.*)')?.['Cache-Control']).toBe(IMMUTABLE)
    expect(vercel.get('/dict/(.*)')?.['Cache-Control']).toBe(IMMUTABLE)
    for (const path of ['/', '/index.html', '/sw.js']) expect(vercel.get(path)?.['Cache-Control']).toBe('no-cache')
  })

  it('sets no header that _headers does not', () => {
    const asNetlify = (source: string) => (source === '/(.*)' ? '/*' : source.replace('(.*)', '*'))
    for (const [source, headers] of vercel) expect(netlify.get(asNetlify(source))).toEqual(headers)
    expect(vercel.size).toBe(netlify.size)
  })
})
