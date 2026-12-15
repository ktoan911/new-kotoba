import { fakeTurso } from '../../src/test/fakeTurso.js'
import type { AccountResponse } from '../../src/account/protocol.js'
import { handleAccount } from './account.js'
import type { Deps } from './http.js'

/** Test helpers for the functions (not a route: Vercel skips files under `_lib`). */

export const ENV = {
  TURSO_URL: 'libsql://kotoba-test.turso.io',
  TURSO_TOKEN: 'turso-token',
  ACCOUNT_SECRET: 'a-long-random-test-secret',
  DEEPINFRA_API_KEY: 'di_test',
  LEGACY_PASSWORD: 'mật-khẩu-chủ-app', // a placeholder: the real one is only ever set on Vercel
}

export function setup(env: Record<string, string | undefined> = ENV) {
  const turso = fakeTurso(ENV.TURSO_TOKEN)
  let now = Date.parse('2026-12-15T18:48:00Z')
  const deps: Deps = { env: { ...env }, fetch: turso.fetch, now: () => now }
  return {
    turso,
    deps,
    setNow(t: number) {
      now = t
    },
  }
}

export function post(path: string, body: unknown, headers: Record<string, string> = {}): Request {
  return new Request(`https://kotoba.test${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
}

export const bearer = (token: string) => ({ authorization: `Bearer ${token}` })

/** Creates the account of `password` (from its own address, so the sign-in limit stays out of the way). */
export async function signUp(deps: Deps, password: string): Promise<string> {
  const res = await handleAccount(
    post('/api/account', { password, create: true }, { 'x-forwarded-for': `signup-${password}` }),
    deps,
  )
  if (res.status !== 200) throw new Error(`sign-up failed: ${res.status}`)
  return ((await res.json()) as AccountResponse).token
}
