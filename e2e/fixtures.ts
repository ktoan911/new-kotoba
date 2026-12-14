import { test as base, type Route } from '@playwright/test'

export { expect } from '@playwright/test'
export type { Locator, Page, Route } from '@playwright/test'

/**
 * Every spec imports `test` and `expect` from here (spec 2026-12-15 accounts §5.4). By default the page is
 * signed in before it loads (the owner's account, so the app uses the `kotoba` database as before), and
 * the app's server is faked in memory: `/api/account` (passwords → accounts) and `/api/sync` (records per
 * account, pulled by `seq`). `test.use({ signedIn: false })` starts on the sign-in screen.
 */

export interface E2EAccount {
  token: string
  legacy: boolean
}

/** The account every spec is signed in to, unless it says otherwise. */
export const E2E_ACCOUNT: E2EAccount = { token: 'e2etoken'.padEnd(24, '0'), legacy: true }

interface Row {
  tbl: string
  id: string
  data: unknown
  mod: number
  deleted: boolean
  seq: number
}

/** The app's server, in memory, for one test. */
export class FakeApi {
  private readonly accounts = new Map<string, E2EAccount>() // password → account
  private readonly records = new Map<string, Map<string, Row>>() // token → `${tbl}:${id}` → row
  private seq = 0
  /** how many requests each function got */
  readonly hits = { account: 0, sync: 0 }

  /** An account that already exists on the server. */
  register(password: string, legacy = false): E2EAccount {
    const account = { token: `e2eacct${this.accounts.size + 1}`.padEnd(24, '0'), legacy }
    this.accounts.set(password, account)
    return account
  }

  /** The records an account has on the server. */
  rows(token: string): Row[] {
    return [...(this.records.get(token)?.values() ?? [])]
  }

  async account(route: Route): Promise<void> {
    this.hits.account++
    const { password, create } = route.request().postDataJSON() as { password: string; create: boolean }
    let account = this.accounts.get(password)
    let created = false
    if (!account) {
      if (!create) return json(route, 404, { error: { code: 'not_found', message: 'No account with this password.' } })
      account = this.register(password)
      created = true
    }
    return json(route, 200, { ...account, created })
  }

  async sync(route: Route): Promise<void> {
    this.hits.sync++
    const token = /^Bearer ([A-Za-z0-9_-]{20,})$/.exec((await route.request().headerValue('authorization')) ?? '')?.[1]
    if (!token) return json(route, 401, { error: { code: 'unauthorized', message: 'Sign in.' } })
    let mine = this.records.get(token)
    if (!mine) this.records.set(token, (mine = new Map()))
    const req = route.request().postDataJSON() as
      | { op: 'init' }
      | { op: 'push'; rows: Omit<Row, 'seq'>[] }
      | { op: 'pull'; after: number; limit: number }
    if (req.op === 'init') return json(route, 200, { ok: true })
    if (req.op === 'push') {
      for (const r of req.rows) {
        const k = `${r.tbl}:${r.id}`
        const had = mine.get(k)
        if (had && had.mod >= r.mod) continue
        mine.set(k, { ...r, seq: ++this.seq })
      }
      return json(route, 200, { ok: true })
    }
    const rows = [...mine.values()]
      .filter((r) => r.seq > req.after)
      .sort((a, b) => a.seq - b.seq)
      .slice(0, req.limit)
    return json(route, 200, { rows })
  }
}

function json(route: Route, status: number, body: unknown): Promise<void> {
  return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
}

interface Fixtures {
  /** signed in before the first page load (default true) */
  signedIn: boolean
  /** the account it is signed in to */
  account: E2EAccount
  /** the fake server; set up for every test */
  api: FakeApi
}

export const test = base.extend<Fixtures>({
  signedIn: [true, { option: true }],
  account: [E2E_ACCOUNT, { option: true }],
  api: [
    async ({ page, signedIn, account }, use) => {
      const api = new FakeApi()
      // On the context, so requests are caught even when a service worker is in the way.
      await page.context().route('**/api/account', (r) => api.account(r))
      await page.context().route('**/api/sync', (r) => api.sync(r))
      if (signedIn) {
        // Once per tab: signing out later in the test sticks across reloads.
        await page.addInitScript(
          ([key, value]) => {
            if (sessionStorage.getItem('e2e.signedIn')) return
            sessionStorage.setItem('e2e.signedIn', '1')
            localStorage.setItem(key, value)
          },
          ['kotoba.account', JSON.stringify(account)] as const,
        )
      }
      await use(api)
    },
    { auto: true },
  ],
})
