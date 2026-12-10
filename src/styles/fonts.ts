/**
 * index.html loads the Google Fonts CSS (~120 KB of unicode-range rules) as a print-only stylesheet so it
 * does not block the first paint; the CSP (`script-src 'self'`) rules out the usual inline `onload`
 * switch, so the app switches it to every medium here. The `preload` link starts the download early.
 */
export function enableWebFonts(doc: Document = document): void {
  for (const link of doc.querySelectorAll<HTMLLinkElement>('link[data-webfonts]')) link.media = 'all'
}
