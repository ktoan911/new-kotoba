import { registerSW } from 'virtual:pwa-register'
import { toast } from '../ui/toast-store'

/**
 * Registers the service worker (TK §11, `registerType: 'prompt'`): a new version waits until the user
 * presses "Tải lại", so a study session is never reloaded under them.
 */
export function registerServiceWorker(): void {
  const updateSW = registerSW({
    onNeedRefresh() {
      toast.show({
        message: 'Có bản mới, tải lại?',
        actionLabel: 'Tải lại',
        onAction: () => void updateSW(true),
        durationMs: Infinity,
      })
    },
    onOfflineReady() {
      toast.show({ message: 'Đã sẵn sàng dùng ngoại tuyến', durationMs: 4000 })
    },
    onRegisterError(error: unknown) {
      console.warn('Kotoba: không đăng ký được service worker', error)
    },
  })
}
