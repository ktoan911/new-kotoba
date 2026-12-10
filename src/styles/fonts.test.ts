import { describe, expect, it } from 'vitest'
import indexHtml from '../../index.html?raw'
import robots from '../../public/robots.txt?raw'
import { enableWebFonts } from './fonts'

const parse = () => new DOMParser().parseFromString(indexHtml, 'text/html')
const FONTS = 'link[href^="https://fonts.googleapis.com/css2"]'

describe('Google Fonts in index.html (Lighthouse ≥ 90, §11)', () => {
  it('does not block the first paint: preloaded, then a print-only stylesheet switched on by the app', () => {
    const doc = parse()
    const links = [...doc.querySelectorAll<HTMLLinkElement>(FONTS)]
    expect(links.map((l) => [l.rel, l.getAttribute('as'), l.media])).toEqual([
      ['preload', 'style', ''],
      ['stylesheet', null, 'print'],
    ])
    expect(links[1].hasAttribute('data-webfonts')).toBe(true)
    expect(links[0].href).toBe(links[1].href)
  })

  it('loads Be Vietnam Pro (UI) and Noto Sans JP (Japanese) only (spec §5.6)', () => {
    const url = new URL(parse().querySelector<HTMLLinkElement>(`${FONTS}[rel="stylesheet"]`)!.href)
    expect(url.searchParams.getAll('family')).toEqual(['Be Vietnam Pro:wght@400;500;600;700', 'Noto Sans JP:wght@400;500;700'])
    expect(url.searchParams.get('display')).toBe('swap')
  })

  it('enableWebFonts applies the stylesheet to the screen', () => {
    const doc = parse()
    enableWebFonts(doc)
    expect(doc.querySelector<HTMLLinkElement>(`${FONTS}[rel="stylesheet"]`)?.media).toBe('all')
  })
})

describe('search engines (Lighthouse SEO)', () => {
  it('index.html has a Vietnamese meta description', () => {
    expect(parse().querySelector('meta[name="description"]')?.getAttribute('content')).toMatch(/tiếng Nhật/)
  })

  it('robots.txt allows crawling', () => {
    expect(robots).toMatch(/^User-agent: \*\nAllow: \/\n?$/)
  })
})
