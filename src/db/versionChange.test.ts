import { describe, expect, it, vi } from 'vitest'
import Dexie from 'dexie'
import { createDb, DB_VERSION, STORES_V3 } from './db'
import { installReloadOnVersionChange } from './versionChange'
import { newId } from '../lib/ids'

describe('installReloadOnVersionChange', () => {
  it('closes the database and reloads when a newer version opens in another tab', async () => {
    const name = `t-${newId()}`
    const old = createDb(name)
    const reload = vi.fn()
    installReloadOnVersionChange(old, reload)
    await old.open()

    // A newer app version (e.g. a freshly deployed tab) opens the same database at a higher version.
    const newer = new Dexie(name)
    newer.version(DB_VERSION + 1).stores(STORES_V3)
    await newer.open()

    expect(reload).toHaveBeenCalledTimes(1)
    expect(old.isOpen()).toBe(false)
    expect(newer.verno).toBe(DB_VERSION + 1)
    newer.close()
  })
})
