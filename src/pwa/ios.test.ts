import { describe, expect, it } from 'vitest'
import indexHtml from '../../index.html?raw'

/** Every PNG under public/icons and public/splash, as data URLs, keyed by served path (`/icons/x.png`). */
const pngs = Object.fromEntries(
  Object.entries(
    import.meta.glob<string>(['../../public/icons/*.png', '../../public/splash/*.png'], {
      eager: true,
      query: '?inline',
      import: 'default',
    }),
  ).map(([path, url]) => [path.replace('../../public', ''), url]),
)

interface PngInfo {
  width: number
  height: number
  /** False when the PNG has an alpha channel or a transparency chunk (iOS paints transparent pixels black). */
  opaque: boolean
}

function pngInfo(dataUrl: string): PngInfo {
  const bin = atob(dataUrl.slice(dataUrl.indexOf(',') + 1))
  const u32 = (i: number) => ((bin.charCodeAt(i) << 24) | (bin.charCodeAt(i + 1) << 16) | (bin.charCodeAt(i + 2) << 8) | bin.charCodeAt(i + 3)) >>> 0
  const colorType = bin.charCodeAt(25)
  return { width: u32(16), height: u32(20), opaque: colorType !== 4 && colorType !== 6 && !bin.includes('tRNS') }
}

const doc = new DOMParser().parseFromString(indexHtml, 'text/html')
const meta = (name: string) => doc.querySelector(`meta[name="${name}"]`)?.getAttribute('content')

describe('index.html for the iOS home screen', () => {
  it('runs full screen under a translucent status bar, titled Kotoba', () => {
    expect(meta('apple-mobile-web-app-capable')).toBe('yes')
    expect(meta('mobile-web-app-capable')).toBe('yes')
    expect(meta('apple-mobile-web-app-title')).toBe('Kotoba')
    expect(meta('apple-mobile-web-app-status-bar-style')).toBe('black-translucent')
    expect(meta('viewport')).toContain('viewport-fit=cover')
  })

  it('links an opaque 180×180 apple-touch-icon', () => {
    const links = doc.querySelectorAll('link[rel="apple-touch-icon"]')
    expect(links).toHaveLength(1)
    const href = links[0].getAttribute('href')!
    expect(pngs[href]).toBeDefined()
    expect(pngInfo(pngs[href])).toEqual({ width: 180, height: 180, opaque: true })
  })

  it('links an opaque portrait startup image of the exact size for each iPhone screen', () => {
    const screens: string[] = []
    for (const link of doc.querySelectorAll('link[rel="apple-touch-startup-image"]')) {
      const media = link.getAttribute('media')!
      const num = (feature: string) => Number(media.match(new RegExp(`${feature}: (\\d+)`))?.[1])
      const [w, h, dpr] = [num('device-width'), num('device-height'), num('-webkit-device-pixel-ratio')]
      expect(media).toContain('(orientation: portrait)')
      const href = link.getAttribute('href')!
      expect(pngs[href], href).toBeDefined()
      expect(pngInfo(pngs[href])).toEqual({ width: w * dpr, height: h * dpr, opaque: true })
      screens.push(`${w}x${h}@${dpr}`)
    }
    expect(new Set(screens).size).toBe(screens.length)
    // iPhone SE (2nd/3rd gen), 12/13/14, 14 Pro/15/15 Pro/16, 14 Pro Max/15 Pro Max/16 Plus.
    expect(screens).toEqual(expect.arrayContaining(['375x667@2', '390x844@3', '393x852@3', '430x932@3']))
  })
})
