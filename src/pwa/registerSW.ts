import { registerSW } from 'virtual:pwa-register'
import { toast } from '../ui/toast-store'

let refreshToastId: number | undefined

/**
 * Registers the service worker (TK §11, `registerType: 'prompt'`): a new version waits until the user
 * presses "Tải lại", so a study session is never reloaded under them.
 */
export function registerServiceWorker(): void {
  const updateSW = registerSW({
    onNeedRefresh() {
      // A later update check can report a waiting version again; keep a single prompt on screen.
      if (refreshToastId !== undefined && toast.getSnapshot().some((t) => t.id === refreshToastId)) return
      refreshToastId = toast.show({
        message: 'Có bản mới, tải lại?',
        actionLabel: 'Tải lại',
        onAction: () => void updateSW(true),
        durationMs: Infinity,
      })
    },
    onOfflineReady() {
      toast.show({ message: 'Đã sẵn sàng dùng ngoại tuyến', durationMs: 4000 })
    },
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return
      // An installed app can stay open for days; check for a new version each time it comes to the front.
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible') return
        registration.update().catch(() => {
          // Offline or the server is unreachable: try again next time.
        })
      })
    },
    onRegisterError(error: unknown) {
      console.warn('Kotoba: không đăng ký được service worker', error)
    },
  })
}
