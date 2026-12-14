// @vitest-environment node
import { describe, expect, it } from 'vitest'
import type { ApiError, SyncRequest } from '../../src/account/protocol.js'
import { SYNCED, type PushRow, type RemoteRow } from '../../src/sync/engine.js'
import type { Deps } from './http.js'
import { handleSync, SYNCED_TABLES } from './sync.js'
import { bearer, ENV, post, setup, signUp } from './testing.js'

const sync = (deps: Deps, token: string, req: SyncRequest | Record<string, unknown>) =>
  handleSync(post('/api/sync', req, bearer(token)), deps)

async function pull(deps: Deps, token: string, after = 0, limit = 500): Promise<RemoteRow[]> {
  const res = await sync(deps, token, { op: 'pull', after, limit })
  expect(res.status).toBe(200)
  return ((await res.json()) as { rows: RemoteRow[] }).rows
}

const row = (id: string, mod: number, data: object | null = { id, word: `w-${mod}` }): PushRow => ({
  tbl: 'notes',
  id,
  data,
  mod,
  deleted: data === null,
})

describe('POST /api/sync', () => {
  it('keeps the same tables as the sync engine', () => {
    expect([...SYNCED_TABLES]).toEqual([...SYNCED])
  })

  it('answers 401 without a token, with a malformed one, or an unknown one', async () => {
    const { deps } = setup()
    const anon = await handleSync(post('/api/sync', { op: 'init' }), deps)
    expect(anon.status).toBe(401)
    expect((await anon.json()) as ApiError).toEqual({ error: { code: 'unauthorized', message: expect.any(String) } })
    expect((await sync(deps, 'short', { op: 'init' })).status).toBe(401)
    expect((await sync(deps, 'A'.repeat(43), { op: 'init' })).status).toBe(401)
  })

  it('inits, pushes and pulls an account’s rows', async () => {
    const { deps } = setup()
    const a = await signUp(deps, 'account a')
    const init = await sync(deps, a, { op: 'init' })
    expect(init.status).toBe(200)
    expect(await init.json()).toEqual({ ok: true })
    expect(await (await sync(deps, a, { op: 'push', rows: [] })).json()).toEqual({ ok: true })
    const pushed = await sync(deps, a, {
      op: 'push',
      rows: [row('n1', 10), row('n2', 11), { tbl: 'decks', id: 'd1', data: { id: 'd1' }, mod: 12, deleted: false }],
    })
    expect(pushed.status).toBe(200)
    const rows = await pull(deps, a)
    expect(rows).toEqual([
      { tbl: 'notes', id: 'n1', data: { id: 'n1', word: 'w-10' }, mod: 10, deleted: false, seq: 1 },
      { tbl: 'notes', id: 'n2', data: { id: 'n2', word: 'w-11' }, mod: 11, deleted: false, seq: 2 },
      { tbl: 'decks', id: 'd1', data: { id: 'd1' }, mod: 12, deleted: false, seq: 3 },
    ])
    expect(await pull(deps, a, 1, 1)).toEqual([rows[1]])
  })

  it('keeps accounts apart: A never sees B’s rows, even with the same ids', async () => {
    const { deps } = setup()
    const a = await signUp(deps, 'account a')
    const b = await signUp(deps, 'account b')
    await sync(deps, a, { op: 'push', rows: [row('n1', 10, { mine: 'a' })] })
    await sync(deps, b, { op: 'push', rows: [row('n1', 5, { mine: 'b' }), row('n2', 6, { mine: 'b' })] })
    expect((await pull(deps, a)).map((r) => r.data)).toEqual([{ mine: 'a' }])
    expect((await pull(deps, b)).map((r) => r.data)).toEqual([{ mine: 'b' }, { mine: 'b' }])
  })

  it('keeps the newer change (by mod); a newer one takes the next seq', async () => {
    const { deps } = setup()
    const a = await signUp(deps, 'account a')
    await sync(deps, a, { op: 'push', rows: [row('n1', 10), row('n2', 10)] })
    await sync(deps, a, { op: 'push', rows: [row('n1', 5)] })
    expect((await pull(deps, a))[0]).toMatchObject({ id: 'n1', mod: 10, data: { word: 'w-10' }, seq: 1 })
    await sync(deps, a, { op: 'push', rows: [row('n1', 20, null)] })
    const rows = await pull(deps, a)
    expect(rows.map((r) => [r.id, r.seq])).toEqual([
      ['n2', 2],
      ['n1', 3],
    ])
    expect(rows[1]).toEqual({ tbl: 'notes', id: 'n1', data: null, mod: 20, deleted: true, seq: 3 })
  })

  it('sends a record whose JSON does not parse without data (undefined, as tursoRemote)', async () => {
    const { deps, turso } = setup()
    const a = await signUp(deps, 'account a')
    await sync(deps, a, { op: 'push', rows: [row('n1', 10)] })
    turso.db.prepare("UPDATE kotoba_account_records SET data = '{broken'").all()
    const [r] = await pull(deps, a)
    expect(r.data).toBeUndefined()
    expect(r).toMatchObject({ id: 'n1', mod: 10, seq: 1 })
  })

  it.each([
    ['an unknown table', { ...row('n1', 1), tbl: 'settings' }],
    ['an empty id', row('', 1)],
    ['an id over 200 characters', row('x'.repeat(201), 1)],
    ['an id that is not a string', { ...row('n1', 1), id: 7 }],
    ['a mod that is not a number', { ...row('n1', 1), mod: '5' }],
    ['deleted that is not a boolean', { ...row('n1', 1), deleted: 0 }],
    ['data that is an array', { ...row('n1', 1), data: [1] }],
    ['data that is a string', { ...row('n1', 1), data: 'x' }],
    ['a row that is not an object', 'n1'],
  ])('answers 400 for a push with %s, and writes none of it', async (_, bad) => {
    const { deps, turso } = setup()
    const a = await signUp(deps, 'account a')
    const res = await sync(deps, a, { op: 'push', rows: [row('ok', 1), bad] })
    expect(res.status).toBe(400)
    expect(((await res.json()) as ApiError).error.code).toBe('bad_request')
    expect(turso.db.prepare('SELECT COUNT(*) AS n FROM kotoba_account_records').all()).toEqual([{ n: 0 }])
  })

  it('answers 400 for more than 500 rows, a bad pull, or an unknown op', async () => {
    const { deps } = setup()
    const a = await signUp(deps, 'account a')
    const many = Array.from({ length: 501 }, (_, i) => row(`n${i}`, 1, {}))
    expect((await sync(deps, a, { op: 'push', rows: many })).status).toBe(400)
    expect((await sync(deps, a, { op: 'push', rows: many.slice(0, 500) })).status).toBe(200)
    expect((await sync(deps, a, { op: 'push' })).status).toBe(400)
    for (const [after, limit] of [
      [-1, 10],
      [1.5, 10],
      ['0', 10],
      [0, 0],
      [0, 501],
      [0, 2.5],
    ]) {
      expect((await sync(deps, a, { op: 'pull', after, limit })).status).toBe(400)
    }
    expect((await sync(deps, a, { op: 'drop' })).status).toBe(400)
    expect((await sync(deps, a, { op: 'pull', after: 0, limit: 500 })).status).toBe(200)
  })

  it('answers 503 without TURSO_URL or TURSO_TOKEN', async () => {
    for (const name of ['TURSO_URL', 'TURSO_TOKEN']) {
      const { deps } = setup({ ...ENV, [name]: undefined })
      const res = await sync(deps, 'A'.repeat(43), { op: 'init' })
      expect(res.status).toBe(503)
      expect(((await res.json()) as ApiError).error.code).toBe('not_configured')
    }
  })
})
