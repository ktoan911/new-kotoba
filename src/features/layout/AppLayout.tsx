import { Suspense, useEffect } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { useDueCount, useSettings } from '../../hooks/useLiveQuery'
import ErrorBoundary from '../../ui/ErrorBoundary'
import Toaster from '../../ui/Toast'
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

export default function AppLayout() {
  const dueCount = useDueCount()
  const { pathname } = useLocation()
  useThemeAttribute()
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
