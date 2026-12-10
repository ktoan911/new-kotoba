import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerSW, type RegisterSWOptions } from 'virtual:pwa-register'
import { toast } from '../ui/toast-store'
import { registerServiceWorker } from './registerSW'

vi.mock('virtual:pwa-register', () => ({ registerSW: vi.fn() }))

const updateSW = vi.fn<(reload?: boolean) => Promise<void>>()
let options: RegisterSWOptions

function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state })
  document.dispatchEvent(new Event('visibilitychange'))
}

beforeEach(() => {
  updateSW.mockReset().mockResolvedValue(undefined)
  vi.mocked(registerSW).mockReset().mockImplementation((o = {}) => {
    options = o
    return updateSW
  })
  registerServiceWorker()
})

afterEach(() => {
  toast.clear()
  delete (document as { visibilityState?: unknown }).visibilityState
})

const refreshToasts = () => toast.getSnapshot().filter((t) => t.message === 'Có bản mới, tải lại?')

describe('registerServiceWorker', () => {
  it('shows one sticky reload prompt even if a new version is reported twice', () => {
    options.onNeedRefresh?.()
    options.onNeedRefresh?.()
    expect(refreshToasts()).toHaveLength(1)
    expect(refreshToasts()[0]).toMatchObject({ actionLabel: 'Tải lại', durationMs: Infinity })

    refreshToasts()[0].onAction?.()
    expect(updateSW).toHaveBeenCalledWith(true)
  })

  it('prompts again after the user closed the prompt', () => {
    options.onNeedRefresh?.()
    toast.dismiss(refreshToasts()[0].id)
    options.onNeedRefresh?.()
    expect(refreshToasts()).toHaveLength(1)
  })

  it('checks for a new version whenever the app comes back to the foreground', () => {
    const update = vi.fn(() => Promise.resolve())
    options.onRegisteredSW?.('./sw.js', { update } as unknown as ServiceWorkerRegistration)

    setVisibility('hidden')
    expect(update).not.toHaveBeenCalled()
    setVisibility('visible')
    expect(update).toHaveBeenCalledOnce()
  })

  it('ignores a failed update check (offline)', async () => {
    const update = vi.fn(() => Promise.reject(new TypeError('Failed to fetch')))
    options.onRegisteredSW?.('./sw.js', { update } as unknown as ServiceWorkerRegistration)
    setVisibility('visible')
    await Promise.resolve()
    expect(update).toHaveBeenCalledOnce()
  })
})
