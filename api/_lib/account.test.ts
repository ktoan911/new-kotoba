// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import type { AccountResponse, ApiError } from '../../src/account/protocol.js'
import { handleAccount, LOGIN_PER_MINUTE } from './account.js'
import { accountId } from './auth.js'
import { ENV, post, setup } from './testing.js'

const signIn = (deps: Parameters<typeof handleAccount>[1], password: string, create: boolean, ip = '1.2.3.4') =>
  handleAccount(post('/api/account', { password, create }, { 'x-forwarded-for': `${ip}, 10.0.0.1` }), deps)

async function body<T>(res: Response): Promise<T> {
  return (await res.json()) as T
}

describe('POST /api/account', () => {
  it('creates an account, then signs in to it', async () => {
    const { deps } = setup()
    const created = await signIn(deps, 'hello world', true)
    expect(created.status).toBe(200)
    expect(created.headers.get('content-type')).toBe('application/json')
    expect(created.headers.get('cache-control')).toBe('no-store')
    const a = await body<AccountResponse>(created)
    expect(a).toEqual({ token: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/), created: true, legacy: false })
    expect(a.token).toBe(await accountId(ENV.ACCOUNT_SECRET, 'hello world'))

    const again = await body<AccountResponse>(await signIn(deps, 'hello world', false))
    expect(again).toEqual({ token: a.token, created: false, legacy: false })
    // asking to create an account that exists signs in to it
    expect(await body<AccountResponse>(await signIn(deps, 'hello world', true))).toEqual(again)
  })

  it('answers 404 for a password without an account, and creates nothing', async () => {
    const { deps, turso } = setup()
    const res = await signIn(deps, 'nobody here', false)
    expect(res.status).toBe(404)
    expect(await body<ApiError>(res)).toEqual({ error: { code: 'not_found', message: expect.any(String) } })
    expect(turso.db.prepare('SELECT COUNT(*) AS n FROM kotoba_accounts').all()).toEqual([{ n: 0 }])
  })

  it('reads the password after NFC and trimming, as the app does', async () => {
    const { deps } = setup()
    const a = await body<AccountResponse>(await signIn(deps, 'café ', true))
    const b = await body<AccountResponse>(await signIn(deps, '  café', false))
    expect(b.token).toBe(a.token)
  })

  it('never stores the password', async () => {
    const { deps, turso } = setup()
    await signIn(deps, 'my secret words', true)
    const dump = JSON.stringify(turso.db.prepare('SELECT * FROM kotoba_accounts').all())
    expect(dump).not.toContain('my secret words')
  })

  it.each([
    ['too short', { password: 'abc', create: true }],
    ['too short once trimmed', { password: '  ab  ', create: true }],
    ['too long', { password: 'x'.repeat(201), create: true }],
    ['no password', { create: true }],
    ['create is not a boolean', { password: 'hello world', create: 'yes' }],
    ['not an object', ['hello world']],
  ])('answers 400 when the body is %s', async (_, sent) => {
    const { deps } = setup()
    const res = await handleAccount(post('/api/account', sent), deps)
    expect(res.status).toBe(400)
    expect((await body<ApiError>(res)).error.code).toBe('bad_request')
  })

  it('counts a password length in code points (200 emoji are fine)', async () => {
    const { deps } = setup()
    expect((await signIn(deps, '😀'.repeat(200), true)).status).toBe(200)
    expect((await signIn(deps, '😀'.repeat(201), true)).status).toBe(400)
  })

  it('answers 400 for a body that is not JSON, 413 for one too large, 405 for GET', async () => {
    const { deps } = setup()
    expect((await handleAccount(post('/api/account', '{"password":'), deps)).status).toBe(400)
    const big = await handleAccount(post('/api/account', { password: 'x'.repeat(3000), create: true }), deps)
    expect(big.status).toBe(413)
    expect((await body<ApiError>(big)).error.code).toBe('too_large')
    const get = await handleAccount(new Request('https://kotoba.test/api/account'), deps)
    expect(get.status).toBe(405)
    expect(get.headers.get('allow')).toBe('POST')
  })

  it(`allows ${LOGIN_PER_MINUTE} requests a minute from one address, then 429 with the wait`, async () => {
    const { deps, setNow } = setup()
    setNow(Date.parse('2026-12-15T10:00:23Z'))
    for (let i = 0; i < LOGIN_PER_MINUTE; i++) expect((await signIn(deps, `guess ${i}`, false)).status).toBe(404)
    const limited = await signIn(deps, 'guess again', true)
    expect(limited.status).toBe(429)
    const { error } = await body<ApiError>(limited)
    expect(error).toEqual({ code: 'rate_limited', message: 'Rate limit reached on requests per minute. Please try again in 37s.' })
    // the app's 429 reader (src/ai/groq.ts) finds the wait, and it is not a daily limit
    expect(/try again in ([\d.hms]+?)\.?(?:\s|$)/i.exec(error.message)?.[1]).toBe('37s')
    expect(/per day|\(RPD\)|\(TPD\)/i.test(error.message)).toBe(false)
    // nothing was created while limited
    expect((await signIn(deps, 'guess again', false, '5.6.7.8')).status).toBe(404)
    // another address is not limited; the next minute is a new count
    expect((await signIn(deps, 'other', false, '9.9.9.9')).status).toBe(404)
    setNow(Date.parse('2026-12-15T10:01:00Z'))
    expect((await signIn(deps, 'guess again', false)).status).toBe(404)
  })

  it('says legacy only for LEGACY_PASSWORD', async () => {
    const { deps } = setup()
    const owner = await body<AccountResponse>(await signIn(deps, ' owner-password', true))
    expect(owner.legacy).toBe(true)
    expect((await body<AccountResponse>(await signIn(deps, 'owner-password', false))).legacy).toBe(true)
    expect((await body<AccountResponse>(await signIn(deps, 'owner-passwor', true))).legacy).toBe(false)
  })

  it('works without LEGACY_PASSWORD (nobody is legacy)', async () => {
    const { deps } = setup({ ...ENV, LEGACY_PASSWORD: undefined } as Record<string, string | undefined>)
    const res = await signIn(deps, 'owner-password', true)
    expect(res.status).toBe(200)
    expect((await body<AccountResponse>(res)).legacy).toBe(false)
  })

  it.each(['TURSO_URL', 'TURSO_TOKEN', 'ACCOUNT_SECRET'])('answers 503 without %s', async (name) => {
    const { deps } = setup({ ...ENV, [name]: '' })
    const res = await signIn(deps, 'hello world', true)
    expect(res.status).toBe(503)
    expect(await body<ApiError>(res)).toEqual({ error: { code: 'not_configured', message: expect.stringContaining(name) } })
  })

  it('answers 503 when TURSO_URL is not a Turso URL', async () => {
    const { deps } = setup({ ...ENV, TURSO_URL: 'https://example.com' })
    expect((await signIn(deps, 'hello world', true)).status).toBe(503)
  })

  it('answers 502 when Turso cannot be reached', async () => {
    const { deps, turso } = setup()
    turso.setOnline(false)
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const res = await signIn(deps, 'hello world', true)
    expect(res.status).toBe(502)
    expect((await body<ApiError>(res)).error.code).toBe('server')
    expect(JSON.stringify(err.mock.calls)).not.toContain('hello world')
    err.mockRestore()
  })
})
