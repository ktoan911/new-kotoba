import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import RecoveryScreen from './features/backup/RecoveryScreen'
import ErrorBoundary from './ui/ErrorBoundary'
import { notifyIfDue } from './pwa/notify'
import { registerServiceWorker } from './pwa/registerSW'
import { enableWebFonts } from './styles/fonts'
import './styles/tokens.css'
import './styles/base.css'
import './styles/forms.css'

enableWebFonts()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary fallback={<RecoveryScreen />}>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)

registerServiceWorker()

// TK §10: "time to study" notification when the installed app opens or comes back to the foreground.
void notifyIfDue()
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') void notifyIfDue()
})
