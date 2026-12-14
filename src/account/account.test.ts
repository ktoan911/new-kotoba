import { beforeEach, describe, expect, it } from 'vitest'
import { ACCOUNT_KEY, authHeader, clearAccount, dbNameFor, getAccount, login } from './account'

const TOKEN = 'abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG'

function server(status: number, body: unknown) {
  const calls: { url: string; body: unknown }[] = []
  const f = (async (url: string, init: RequestInit) => {
    calls.push({ url, body: JSON.parse(init.body as string) })
    return new Response(JSON.stringify(body), { status })
  }) as unknown as typeof fetch
  return { f, calls }
}

beforeEach(() => localStorage.clear())

describe('account', () => {
  it('signs in, keeps only the token, and names the local database', async () => {
    const { f, calls } = server(200, { token: TOKEN, created: false, legacy: false })
    const r = await login('  mật khẩu ', false, f)
    expect(r).toEqual({ ok: true, account: { token: TOKEN, legacy: false }, created: false })
    expect(calls).toEqual([{ url: '/api/account', body: { password: 'mật khẩu', create: false } }])
    expect(localStorage.getItem(ACCOUNT_KEY)).not.toContain('mật khẩu')
    expect(getAccount()).toEqual({ token: TOKEN, legacy: false })
    expect(dbNameFor(getAccount()!)).toBe(`kotoba-${TOKEN.slice(0, 16)}`)
    expect(dbNameFor({ token: TOKEN, legacy: true })).toBe('kotoba')
    expect(authHeader()).toEqual({ Authorization: `Bearer ${TOKEN}` })
    clearAccount()
    expect(getAccount()).toBeNull()
    expect(() => authHeader()).toThrow()
  })

  it('an unknown password is not_found and keeps nothing; short passwords never leave the device', async () => {
    const { f, calls } = server(404, { error: { code: 'not_found', message: 'x' } })
    expect(await login('abcd', false, f)).toMatchObject({ ok: false, reason: 'not_found' })
    expect(getAccount()).toBeNull()
    expect(await login('abc', true, f)).toMatchObject({ ok: false, reason: 'too_short' })
    expect(calls).toHaveLength(1)
  })

  it('maps rate limits, missing server config, server errors and no network', async () => {
    expect(await login('abcd', false, server(429, {}).f)).toMatchObject({ reason: 'rate_limited' })
    expect(await login('abcd', false, server(503, {}).f)).toMatchObject({ reason: 'not_configured' })
    expect(await login('abcd', false, server(500, {}).f)).toMatchObject({ reason: 'server' })
    const offline = (async () => {
      throw new TypeError('Failed to fetch')
    }) as unknown as typeof fetch
    expect(await login('abcd', false, offline)).toMatchObject({ reason: 'offline' })
  })

  it('ignores a malformed stored account', () => {
    localStorage.setItem(ACCOUNT_KEY, '{"token":"short"}')
    expect(getAccount()).toBeNull()
  })
})
