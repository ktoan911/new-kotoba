// Builds the PNG app icons and the iOS launch images from public/icons/icon.svg (the source of truth).
// It needs Playwright's Chromium, so run it in the Playwright image that bin/e2e uses:
//
//   docker run --rm -v "$PWD":/app -w /app -u "$(id -u):$(id -g)" -e HOME=/tmp \
//     mcr.microsoft.com/playwright:v1.65.2-noble node scripts/build-icons.mjs
//
// The output is committed; run it again only after changing icon.svg.
//
// The screenshots are uncompressed (pwa-512 ~110 KB). After a rebuild, compress them again (committed files
// are ~10x smaller, and the service worker precaches them) in a throwaway container, no npm dependency:
//
//   docker run --rm -v "$PWD/public:/w" -w /w alpine:3 sh -c 'apk add --no-cache pngquant oxipng &&
//     for f in icons/*.png splash/*.png; do pngquant --quality=70-95 --strip --force --skip-if-larger --ext .png "$f"; done &&
//     for f in icons/*.png splash/*.png; do oxipng -o4 --strip safe -q "$f"; done'
import { readFileSync } from 'node:fs'
import { chromium } from '@playwright/test'

const ICONS = 'public/icons'
const SPLASH = 'public/splash'
/** Manifest background_color and --color-bg: the launch screen matches the page that follows it. */
const PAGE_BG = '#f4f5fb'

const source = readFileSync(`${ICONS}/icon.svg`, 'utf8')
const defs = /<defs>[\s\S]*?<\/defs>/.exec(source)?.[0]
const glyph = /<g id="glyph"[\s\S]*?<\/g>/.exec(source)?.[0]
if (!defs || !glyph) throw new Error('icon.svg: <defs> or <g id="glyph"> not found')

/** The glyph scaled about the centre of the 512 grid. */
const scaled = (k) => `<g transform="translate(256 256) scale(${k}) translate(-256 -256)">${glyph}</g>`

/** A full-bleed square: the platform masks or rounds it (maskable, apple-touch). Opaque. */
const fullBleed = (k) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${defs}<rect width="512" height="512" fill="url(#brand)"/>${scaled(k)}</svg>`

/** A launch image: the rounded icon, a quarter of the width, centred on the page colour. */
function splash(w, h) {
  const size = Math.round(w / 4)
  const x = (w - size) / 2
  const y = (h - size) / 2
  const icon = source.replace('<svg ', `<svg x="${x}" y="${y}" width="${size}" height="${size}" `)
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="${PAGE_BG}"/>${icon}</svg>`
}

const SPLASH_SIZES = [
  [750, 1334], [828, 1792], [1125, 2436], [1170, 2532], [1179, 2556], [1206, 2622],
  [1242, 2208], [1242, 2688], [1260, 2736], [1284, 2778], [1290, 2796], [1320, 2868],
]

/** [file, width, height, svg, transparent background] */
const jobs = [
  [`${ICONS}/pwa-192x192.png`, 192, 192, source, true],
  [`${ICONS}/pwa-512x512.png`, 512, 512, source, true],
  // Maskable: everything inside the central 80 % (the safe zone), so the glyph is drawn smaller.
  [`${ICONS}/maskable-icon-512x512.png`, 512, 512, fullBleed(0.8), false],
  // iOS rounds the corners itself and shows transparency as black.
  [`${ICONS}/apple-touch-icon-180x180.png`, 180, 180, fullBleed(0.92), false],
  ...SPLASH_SIZES.map(([w, h]) => [`${SPLASH}/splash-${w}x${h}.png`, w, h, splash(w, h), false]),
]

const browser = await chromium.launch()
try {
  for (const [file, w, h, svg, transparent] of jobs) {
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 })
    const sized = svg.replace(/^<svg /, `<svg width="${w}" height="${h}" `)
    await page.setContent(`<!doctype html><body style="margin:0;background:transparent">${sized}</body>`)
    await page.screenshot({ path: file, omitBackground: transparent, clip: { x: 0, y: 0, width: w, height: h } })
    await page.close()
    console.log(file)
  }
} finally {
  await browser.close()
}
