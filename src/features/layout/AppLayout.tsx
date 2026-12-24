import { Suspense, useEffect } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { useDueCount, useSettings } from '../../hooks/useLiveQuery'
import ErrorBoundary from '../../ui/ErrorBoundary'
import Toaster from '../../ui/Toast'
import { readDevicePush, syncPush } from '../../pwa/push'
import NavBar from './NavBar'
import { scrollRoot } from './shell'

/** `theme: 'auto'` leaves `data-theme` unset, so tokens.css follows `prefers-color-scheme`. */
function useThemeAttribute(): void {
  const theme = useSettings()?.theme
  useEffect(() => {
    const root = document.documentElement
    if (theme === 'light' || theme === 'dark') root.dataset.theme = theme
    else delete root.dataset.theme
  }, [theme])
}

/**
 * Thông báo đẩy: keep the server's copy of this device's reminder settings and today's plan current: a
 * little after opening, when the reminder settings change, and as the app goes to the background.
 */
function usePushSync(): void {
  const settings = useSettings()
  const reminder = settings ? `${settings.reminderTime}|${settings.dayStartsAt}` : undefined
  useEffect(() => {
    if (reminder === undefined || !readDevicePush()) return
    const t = setTimeout(() => void syncPush(), 4000)
    return () => clearTimeout(t)
  }, [reminder])
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden' && readDevicePush()) void syncPush({ keepalive: true })
    }
    document.addEventListener('visibilitychange', onHide)
    return () => document.removeEventListener('visibilitychange', onHide)
  }, [])
}

export default function AppLayout() {
  const dueCount = useDueCount()
  const { pathname } = useLocation()
  useThemeAttribute()
  usePushSync()
  // In the app shell `#main` stays mounted between screens: each screen starts at its top.
  useEffect(() => {
    scrollRoot()?.scrollTo?.(0, 0)
  }, [pathname])

  return (
    <div className="app">
      <NavBar dueCount={dueCount} />
      <main className="main" id="main">
        {/* Keyed by path so an error on one screen clears when the user navigates away. */}
        <ErrorBoundary key={pathname}>
          <Suspense
            fallback={
              <p className="loading" role="status">
                Đang tải…
              </p>
            }
          >
            <Outlet />
          </Suspense>
        </ErrorBoundary>
      </main>
      <Toaster />
    </div>
  )
}
