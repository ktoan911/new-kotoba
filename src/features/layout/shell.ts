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

const TEXT_FIELD = 'textarea, select, [contenteditable="true"], input:not([type="checkbox"], [type="radio"], [type="range"], [type="button"], [type="submit"], [type="reset"], [type="file"], [type="color"])'

/** Turns the app shell on when installed. Call once, before the first render. */
export function enableShell(): void {
  if (!isStandalone()) return
  const root = document.documentElement
  root.setAttribute('data-shell', '')
  // iOS scrolls the page itself to show a field above the keyboard, even with overflow: hidden, and may
  // leave it scrolled once the keyboard is gone: put it back when no text field has the focus any more.
  const reset = () => {
    if (document.activeElement?.matches(TEXT_FIELD)) return
    if (window.scrollX !== 0 || window.scrollY !== 0) window.scrollTo(0, 0)
  }
  document.addEventListener('focusout', () => setTimeout(reset, 100))
  window.visualViewport?.addEventListener('resize', reset)
}
