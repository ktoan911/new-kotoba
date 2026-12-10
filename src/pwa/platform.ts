/** Which "add to home screen" hint to show: Safari's Share-menu steps, or "open this page in Safari first". */
export type InstallHint = 'safari' | 'open-in-safari' | null

export interface InstallHintEnv {
  userAgent: string
  maxTouchPoints: number
  /** Already running as the installed app. */
  standalone: boolean
  /** The user closed the hint before (`meta.iosInstallHintDismissed`). */
  dismissed: boolean
}

const IOS_DEVICE = /iPhone|iPad|iPod/
/** Other iOS browsers, and in-app browsers (Facebook, Instagram, Zalo, LINE, Google app). */
const NOT_SAFARI = /CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|GSA\/|FBAN|FBAV|Instagram|Zalo|Line\//

/**
 * iOS only lets Safari add a web app to the home screen reliably, through Share → "Thêm vào Màn hình chính".
 * iPadOS Safari reports a Mac user agent; a Mac with touch points is an iPad.
 */
export function iosInstallHint(env: InstallHintEnv): InstallHint {
  const { userAgent: ua } = env
  const ios = IOS_DEVICE.test(ua) || (/Macintosh/.test(ua) && env.maxTouchPoints > 1)
  if (!ios || env.standalone || env.dismissed) return null
  return /Safari\//.test(ua) && !NOT_SAFARI.test(ua) ? 'safari' : 'open-in-safari'
}

/** Running as the installed app: `display-mode: standalone`, or `navigator.standalone` on iOS. */
export function isStandalone(): boolean {
  if ((navigator as { standalone?: boolean }).standalone === true) return true
  return typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches
}
