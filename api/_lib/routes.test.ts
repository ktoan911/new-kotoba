// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as account from '../account.js'
import * as ai from '../ai.js'
import * as push from '../push.js'
import * as sync from '../sync.js'
import { fakeTurso } from '../../src/test/fakeTurso.js'
import { ENV, post } from './testing.js'

/** The route files: process.env and the global fetch, wired to the handlers. */

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('the Vercel Functions', () => {
  it.each([
    ['account', account],
    ['sync', sync],
    ['ai', ai],
    ['push', push],
  ])('/api/%s answers 405 to methods other than POST', async (name, mod) => {
    for (const method of ['GET', 'PUT', 'PATCH', 'DELETE'] as const) {
      const res = await mod[method](new Request(`https://kotoba.test/api/${name}`, { method }))
      expect(res.status).toBe(405)
      expect(await res.json()).toEqual({ error: { code: 'bad_request', message: 'Only POST is allowed.' } })
    }
  })

  it('reads process.env: 503 until it is set, then works with the global fetch', async () => {
    for (const [k] of Object.entries(ENV)) vi.stubEnv(k, '')
    const req = () => post('/api/account', { password: 'hello world', create: true })
    expect((await account.POST(req())).status).toBe(503)

    for (const [k, v] of Object.entries(ENV)) vi.stubEnv(k, v)
    const turso = fakeTurso(ENV.TURSO_TOKEN)
    vi.stubGlobal('fetch', turso.fetch)
    const res = await account.POST(req())
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ created: true, legacy: false })
  })
})
