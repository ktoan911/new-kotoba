import { createDb, OWNER_META_KEY, type KotobaDB } from '../db/db'
import { dbNameFor, LEGACY_DB, setAccount, type Account } from './account'

/**
 * The local database of the signed-in account, chosen before anything reads it (spec 2026-12-15 accounts
 * §5.2). The owner's account (`legacy`) takes over `kotoba`, the database every device had before accounts.
 * A stored account only says it is the owner's, so `kotoba` remembers which account took it over (the
 * SHA-256 of its token, never the token itself: it stays after signing out): the first owner's account to
 * open it claims it (an existing `kotoba` with no owner yet is the owner's data, moving to the account), and
 * any other account that says `legacy` is treated as an ordinary one, with its own `kotoba-<token>` database.
 */

export async function tokenDigest(token: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export interface AccountDb {
  db: KotobaDB
  /** the account as this device treats it: `legacy` only when `kotoba` is its own */
  account: Account
}

export async function openAccountDb(account: Account): Promise<AccountDb> {
  if (!account.legacy) return { db: createDb(dbNameFor(account)), account }
  const legacy = createDb(LEGACY_DB)
  let owner: unknown
  let mine: string
  try {
    mine = await tokenDigest(account.token)
    owner = await legacy.transaction('rw', legacy.meta, async () => {
      const row = await legacy.meta.get(OWNER_META_KEY)
      if (row !== undefined) return row.value
      await legacy.meta.put({ key: OWNER_META_KEY, value: mine })
      return mine
    })
  } catch {
    // `kotoba` could not be read (a failed upgrade, storage trouble): open it as before, so the app's
    // recovery screen can show what is wrong.
    return { db: legacy, account }
  }
  if (owner === mine) return { db: legacy, account }
  legacy.close()
  const ordinary: Account = { token: account.token, legacy: false }
  try {
    setAccount(ordinary)
  } catch {
    // not kept: this device treats it as ordinary each time it starts
  }
  return { db: createDb(dbNameFor(ordinary)), account: ordinary }
}
