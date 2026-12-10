import { afterEach, describe, expect, it, vi } from 'vitest'
import { iosInstallHint, isStandalone } from './platform'

const UA = {
  iphoneSafari:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  // iPadOS 13+ Safari asks for the desktop site: the user agent says Mac, only touch support tells them apart.
  macSafari:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  ipadSafari:
    'Mozilla/5.0 (iPad; CPU OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Mobile/15E148 Safari/604.1',
  iphoneChrome:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1',
  iphoneFirefox:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/133.0 Mobile/15E148 Safari/605.1.15',
  iphoneZalo:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Zalo iOS/530',
  androidChrome:
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  windowsChrome:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
}

const env = { userAgent: UA.iphoneSafari, maxTouchPoints: 5, standalone: false, dismissed: false }

describe('iosInstallHint', () => {
  it('shows the Share-menu steps in Safari on iPhone and iPad', () => {
    expect(iosInstallHint(env)).toBe('safari')
    expect(iosInstallHint({ ...env, userAgent: UA.ipadSafari })).toBe('safari')
    expect(iosInstallHint({ ...env, userAgent: UA.macSafari, maxTouchPoints: 5 })).toBe('safari')
  })

  it('is hidden in the installed app', () => {
    expect(iosInstallHint({ ...env, standalone: true })).toBeNull()
  })

  it('is hidden once dismissed', () => {
    expect(iosInstallHint({ ...env, dismissed: true })).toBeNull()
  })

  it('is hidden on Android, desktop and a Mac without touch', () => {
    expect(iosInstallHint({ ...env, userAgent: UA.androidChrome })).toBeNull()
    expect(iosInstallHint({ ...env, userAgent: UA.windowsChrome, maxTouchPoints: 0 })).toBeNull()
    expect(iosInstallHint({ ...env, userAgent: UA.macSafari, maxTouchPoints: 0 })).toBeNull()
  })

  it('asks other iOS browsers and in-app browsers to open the page in Safari', () => {
    expect(iosInstallHint({ ...env, userAgent: UA.iphoneChrome })).toBe('open-in-safari')
    expect(iosInstallHint({ ...env, userAgent: UA.iphoneFirefox })).toBe('open-in-safari')
    expect(iosInstallHint({ ...env, userAgent: UA.iphoneZalo })).toBe('open-in-safari')
  })
})

describe('isStandalone', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    delete (navigator as { standalone?: boolean }).standalone
  })

  const displayMode = (standalone: boolean) =>
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: standalone && q === '(display-mode: standalone)' }))

  it('is true for display-mode standalone or the iOS home-screen app', () => {
    displayMode(true)
    expect(isStandalone()).toBe(true)

    displayMode(false)
    Object.defineProperty(navigator, 'standalone', { configurable: true, value: true })
    expect(isStandalone()).toBe(true)
  })

  it('is false in a browser tab, also where matchMedia is missing', () => {
    displayMode(false)
    expect(isStandalone()).toBe(false)
    vi.stubGlobal('matchMedia', undefined)
    expect(isStandalone()).toBe(false)
  })
})
