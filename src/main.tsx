import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { ACCOUNT_KEY, getAccount, type Account } from './account/account'
import { openAccountDb } from './account/accountDb'
import FirstSyncScreen from './account/FirstSyncScreen'
import LoginScreen from './account/LoginScreen'
import { setDb } from './db/db'
import { installReloadOnVersionChange } from './db/versionChange'
import RecoveryScreen from './features/backup/RecoveryScreen'
import { enableShell } from './features/layout/shell'
import ErrorBoundary from './ui/ErrorBoundary'
import { notifyIfDue } from './pwa/notify'
import { registerServiceWorker } from './pwa/registerSW'
import { enableWebFonts } from './styles/fonts'
import { moveLocalPrefs } from './db/prefs'
import { awaitsFirstPull, startSync } from './sync/sync'
import './styles/tokens.css'
import './styles/base.css'
import './styles/buttons.css'
import './styles/nav.css'
import './styles/dialog.css'
import './styles/menu.css'
import './styles/toast.css'
import './styles/forms.css'

enableWebFonts()
// The installed app: only the content scrolls, the tab bar stays put (features/layout/shell.ts).
enableShell()

const root = createRoot(document.getElementById('root')!)
// Signing in or out reloads the page, so the account is read once, here.
const account = getAccount()

if (!account) {
  // Signed out: only the sign-in screen. No database is opened, nothing syncs, nothing notifies.
  root.render(
    <StrictMode>
      <LoginScreen />
    </StrictMode>,
  )
} else {
  void openApp(account)
}

/** The longest a new device waits for the account's decks before showing the app anyway. */
const FIRST_PULL_MAX_MS = 10_000

async function openApp(signedIn: Account): Promise<void> {
  // Each account has its own local database (the owner's only when it is theirs); set before anything calls
  // getDb() and before the first sync touches it.
  const { db } = await openAccountDb(signedIn)
  setDb(db)
  // A newer version opening the database in another tab: let its upgrade run, then load the new code here.
  installReloadOnVersionChange(db, () => location.reload())

  // What this device kept in localStorage (Tra từ history…) moves into the account's data, so it syncs.
  await moveLocalPrefs(db).catch(() => {})
  // Read before the first sync marks this device as synced with the account.
  const wait = await awaitsFirstPull()
  // Đồng bộ with the account on the app's server.
  const firstSync = startSync()
  if (wait) {
    root.render(<FirstSyncScreen />)
    await Promise.race([firstSync, new Promise((r) => setTimeout(r, FIRST_PULL_MAX_MS))])
  }

  root.render(
    <StrictMode>
      <ErrorBoundary fallback={<RecoveryScreen />}>
        <App />
      </ErrorBoundary>
    </StrictMode>,
  )

  // TK §10: "time to study" notification when the installed app opens or comes back to the foreground.
  void notifyIfDue()
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void notifyIfDue()
  })
}

registerServiceWorker()

// Signed in or out in another tab: follow it here.
window.addEventListener('storage', (e) => {
  if (e.key !== ACCOUNT_KEY && e.key !== null) return
  if ((getAccount()?.token ?? null) !== (account?.token ?? null)) location.reload()
})
