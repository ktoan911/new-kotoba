import Dexie from 'dexie'
import { beforeEach, describe, expect, it } from 'vitest'
import { exportBackup, restoreBackup, wipeAll } from '../db/backup'
import { createDb, OWNER_META_KEY } from '../db/db'
import { createDeck } from '../db/decks'
import { ACCOUNT_KEY, getAccount, LEGACY_DB, setAccount } from './account'
import { openAccountDb, tokenDigest } from './accountDb'

const OWNER = 'owner-token-0123456789abcdefghij'
const OTHER = 'other-token-0123456789abcdefghij'

beforeEach(async () => {
  localStorage.clear()
  await Dexie.delete(LEGACY_DB)
})

describe('openAccountDb', () => {
  it('an ordinary account gets its own database and never touches kotoba', async () => {
    const { db, account } = await openAccountDb({ token: OTHER, legacy: false })
    expect(db.name).toBe(`kotoba-${OTHER.slice(0, 16)}`)
    expect(account).toEqual({ token: OTHER, legacy: false })
    expect(await Dexie.exists(LEGACY_DB)).toBe(false)
    db.close()
  })

  it('the first owner’s account claims the existing kotoba database (its data moves to the account)', async () => {
    const before = createDb(LEGACY_DB)
    await createDeck(before, { name: 'Dữ liệu cũ' })
    before.close()

    const { db, account } = await openAccountDb({ token: OWNER, legacy: true })
    expect(db.name).toBe(LEGACY_DB)
    expect(account).toEqual({ token: OWNER, legacy: true })
    expect((await db.decks.toArray()).map((d) => d.name)).toEqual(['Dữ liệu cũ'])
    // Only a digest is kept: signing out must not leave the token behind.
    const owner = (await db.meta.get(OWNER_META_KEY))?.value
    expect(owner).toBe(await tokenDigest(OWNER))
    expect(String(owner)).not.toContain(OWNER.slice(0, 16))
    db.close()

    // The owner again: the same database.
    const again = await openAccountDb({ token: OWNER, legacy: true })
    expect(again.db.name).toBe(LEGACY_DB)
    again.db.close()
  })

  it('another account that says legacy is treated as ordinary, and kotoba stays the owner’s', async () => {
    const first = await openAccountDb({ token: OWNER, legacy: true })
    await createDeck(first.db, { name: 'Của chủ app' })
    first.db.close()

    setAccount({ token: OTHER, legacy: true })
    const { db, account } = await openAccountDb({ token: OTHER, legacy: true })
    expect(db.name).toBe(`kotoba-${OTHER.slice(0, 16)}`)
    expect(account).toEqual({ token: OTHER, legacy: false })
    expect(await db.decks.count()).toBe(0)
    // Kept as ordinary, so Cài đặt does not call it the owner's.
    expect(getAccount()).toEqual({ token: OTHER, legacy: false })
    expect(JSON.parse(localStorage.getItem(ACCOUNT_KEY)!)).toEqual({ token: OTHER, legacy: false })
    db.close()

    const legacy = createDb(LEGACY_DB)
    expect((await legacy.meta.get(OWNER_META_KEY))?.value).toBe(await tokenDigest(OWNER))
    expect((await legacy.decks.toArray()).map((d) => d.name)).toEqual(['Của chủ app'])
    legacy.close()
  })

  it('the owner mark survives a wipe and a restore, and never goes into a backup', async () => {
    const { db } = await openAccountDb({ token: OWNER, legacy: true })
    await createDeck(db, { name: 'N2' })
    const file = await exportBackup(db)
    expect(file.meta.map((m) => m.key)).not.toContain(OWNER_META_KEY)

    await wipeAll(db)
    expect(await db.decks.count()).toBe(0)
    expect((await db.meta.get(OWNER_META_KEY))?.value).toBe(await tokenDigest(OWNER))

    // A file that carries someone else's mark cannot hand the database over.
    await restoreBackup(db, { ...file, meta: [...file.meta, { key: OWNER_META_KEY, value: await tokenDigest(OTHER) }] })
    expect(await db.decks.count()).toBe(1)
    expect((await db.meta.get(OWNER_META_KEY))?.value).toBe(await tokenDigest(OWNER))
    db.close()

    const other = await openAccountDb({ token: OTHER, legacy: true })
    expect(other.db.name).not.toBe(LEGACY_DB)
    other.db.close()
  })
})
