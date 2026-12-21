/**
 * The app shell of the installed app (opened from the Home Screen icon): the page itself never scrolls,
 * only `<main id="main">` does, and the tab bar sits under it in the layout instead of `position: fixed`.
 * iOS 26 moves fixed bars while the page scrolls and leaves them out of place after the keyboard closes;
 * with nothing scrolling the page there is nothing to move them. In a browser tab the page scrolls as before,
 * so Safari can still shrink its toolbars. Styles: `[data-shell]` in base.css and the feature stylesheets.
 */

/** Opened as an installed app (iOS Home Screen, or an installed PWA elsewhere). */
export function isStandalone(): boolean {
  if ((navigator as Navigator & { standalone?: boolean }).standalone === true) return true
  return window.matchMedia?.('(display-mode: standalone)').matches === true
}

/** The element that scrolls the screens: `#main` in the app shell, `null` when the window scrolls. */
export function scrollRoot(): HTMLElement | null {
  return document.documentElement.hasAttribute('data-shell') ? document.getElementById('main') : null
}

/**
 * The screen's height in the current orientation when the app fills the screen's width (an installed app
 * on a phone), else 0. iOS 26 can report the installed app's viewport (innerHeight, 100%, 100dvh) a status
 * bar shorter than the screen it really covers, from launch on: the column then stopped that much above the
 * bottom and left an empty strip under the tab bar. screen.width/height are the portrait values whatever
 * the orientation, so the orientation comes from the window. Split view on an iPad is narrower than the
 * screen and keeps the window's own height.
 */
export function fullScreenHeight(): number {
  const s = window.screen
  if (!s?.width || !s?.height) return 0
  const long = Math.max(s.width, s.height)
  const short = Math.min(s.width, s.height)
  const portrait = window.innerHeight >= window.innerWidth
  const [width, height] = portrait ? [short, long] : [long, short]
  return Math.abs(window.innerWidth - width) <= 1 ? height : 0
}

const TEXT_FIELD = 'textarea, select, [contenteditable="true"], input:not([type="checkbox"], [type="radio"], [type="range"], [type="button"], [type="submit"], [type="reset"], [type="file"], [type="color"])'

/** Turns the app shell on when installed. Call once, before the first render. */
export function enableShell(): void {
  if (!isStandalone()) return
  const root = document.documentElement
  root.setAttribute('data-shell', '')

  // The shell's height is the tallest the window has been in this orientation, not `100%`: in an installed
  // app iOS shrinks the viewport (innerHeight, 100%, 100dvh alike) the first time the keyboard opens and
  // keeps it short after it closes, which lifted the tab bar off the bottom. `--app-height` (base.css)
  // keeps the column, and the bar at its foot, at the full screen.
  // Only on iOS (navigator.standalone is iOS's own): an installed app elsewhere may really be made shorter.
  const ios = (navigator as Navigator & { standalone?: boolean }).standalone === true
  let tallest = 0
  let width = 0
  const measure = () => {
    if (!ios) return
    if (window.innerWidth !== width) {
      // A rotation: start over with the new orientation.
      width = window.innerWidth
      tallest = 0
    }
    const height = Math.max(window.innerHeight, fullScreenHeight())
    if (height > tallest) {
      tallest = height
      root.style.setProperty('--app-height', `${tallest}px`)
    }
  }
  measure()
  window.addEventListener('resize', measure)

  // Once no text field has the focus (the keyboard is gone):
  // - iOS may have scrolled the page itself to show the field, even with overflow: hidden: scroll it back;
  // - if the viewport stayed short, hiding the full-height column for one reflow makes WebKit measure it
  //   again and give the full height back. #main keeps its scroll position.
  const recover = () => {
    if (document.activeElement?.matches(TEXT_FIELD)) return
    if (window.scrollX !== 0 || window.scrollY !== 0) window.scrollTo(0, 0)
    if (!ios || window.innerHeight >= tallest - 4) return
    const app = document.querySelector<HTMLElement>('.app')
    if (!app) return
    const main = document.getElementById('main')
    const top = main?.scrollTop ?? 0
    app.style.display = 'none'
    void app.offsetHeight
    app.style.display = ''
    if (main) main.scrollTop = top
    measure()
  }
  document.addEventListener('focusout', () => setTimeout(recover, 140))
  window.visualViewport?.addEventListener('resize', () => setTimeout(recover, 140))
}
