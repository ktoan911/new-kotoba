import type { KotobaDB } from './db'

/**
 * Spec §5.1: when a newer app version opens the database at a higher version (another tab after a
 * deploy), this tab closes its connection so the upgrade is not blocked, then reloads to run the new
 * code. Without it the old tab keeps the old schema open and the new tab's upgrade waits forever.
 */
export function installReloadOnVersionChange(d: KotobaDB, reload: () => void): void {
  d.on('versionchange', () => {
    d.close()
    reload()
    return false
  })
}
