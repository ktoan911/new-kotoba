import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { getDb } from './db/db'
import { installReloadOnVersionChange } from './db/versionChange'
import RecoveryScreen from './features/backup/RecoveryScreen'
import ErrorBoundary from './ui/ErrorBoundary'
import { notifyIfDue } from './pwa/notify'
import { registerServiceWorker } from './pwa/registerSW'
import { enableWebFonts } from './styles/fonts'
import { startSync } from './sync/sync'
import './styles/tokens.css'
import './styles/base.css'
import './styles/buttons.css'
import './styles/nav.css'
import './styles/dialog.css'
import './styles/menu.css'
import './styles/toast.css'
import './styles/forms.css'

enableWebFonts()

// A newer version opening the database in another tab: let its upgrade run, then load the new code here.
installReloadOnVersionChange(getDb(), () => location.reload())

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary fallback={<RecoveryScreen />}>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)

registerServiceWorker()

// Đồng bộ (Turso), when this device was connected in Cài đặt.
startSync()

// TK §10: "time to study" notification when the installed app opens or comes back to the foreground.
void notifyIfDue()
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') void notifyIfDue()
})
