// @vitest-environment node
import { describe, expect, it } from 'vitest'
import {
  BODY_MAX,
  SYNC_PER_MINUTE,
  SYNC_PULL_MAX_BYTES,
  SYNC_ROW_MAX_BYTES,
  type ApiError,
  type SyncRequest,
} from '../../src/account/protocol.js'
import { SYNCED, type PushRow, type RemoteRow } from '../../src/sync/engine.js'
import type { Deps } from './http.js'
import { accountKey } from './auth.js'
import { accountMaxRows, handleSync, SYNCED_TABLES } from './sync.js'
import { bearer, ENV, post, setup, signUp } from './testing.js'

const sync = (deps: Deps, token: string, req: SyncRequest | Record<string, unknown>, ip = '1.2.3.4') =>
  handleSync(post('/api/sync', req, { ...bearer(token), 'x-forwarded-for': ip }), deps)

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

  it('keeps rows under the account key (SHA-256 of the token), never the token', async () => {
    const { deps, turso } = setup()
    const a = await signUp(deps, 'account a')
    await sync(deps, a, { op: 'push', rows: [row('n1', 10)] })
    const accounts = turso.db.prepare('SELECT DISTINCT account FROM kotoba_account_records').all()
    expect(accounts).toEqual([{ account: await accountKey(a) }])
  })

  it('skips a row whose data JSON is over SYNC_ROW_MAX_BYTES, keeps the others, and says which', async () => {
    const { deps, turso } = setup()
    const a = await signUp(deps, 'account a')
    // {"x":"…"} is 8 bytes around the text; "ă" is 2 bytes in UTF-8, so bytes (not characters) count
    const exactly = { x: 'ă'.repeat((SYNC_ROW_MAX_BYTES - 8) / 2) }
    const over = { x: 'ă'.repeat((SYNC_ROW_MAX_BYTES - 8) / 2) + 'a' }
    const res = await sync(deps, a, {
      op: 'push',
      rows: [row('n1', 1), row('big', 1, over), { ...row('fits', 1, exactly), tbl: 'cards' }, row('gone', 1, null)],
    })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, skipped: [{ tbl: 'notes', id: 'big' }] })
    expect((await pull(deps, a)).map((r) => r.id)).toEqual(['n1', 'fits', 'gone'])
    expect(turso.db.prepare('SELECT n FROM kotoba_account_rows').all()).toEqual([{ n: 3 }])
    // only skipped rows: still 200
    expect(await (await sync(deps, a, { op: 'push', rows: [row('big', 2, over)] })).json()).toEqual({
      ok: true,
      skipped: [{ tbl: 'notes', id: 'big' }],
    })
  })

  it('accepts a push body up to BODY_MAX.sync (4 MiB)', async () => {
    const { deps } = setup()
    const a = await signUp(deps, 'account a')
    expect(BODY_MAX.sync).toBe(4 * 1024 * 1024)
    const rows = Array.from({ length: 8 }, (_, i) => row(`n${i}`, 1, { x: 'a'.repeat(480 * 1024) }))
    const res = await sync(deps, a, { op: 'push', rows })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })
  })

  it('stops a pull page at about SYNC_PULL_MAX_BYTES, then the next pages bring the rest', async () => {
    const { deps } = setup()
    const a = await signUp(deps, 'account a')
    const big = (i: number) => row(`n${i}`, 1, { x: String(i).repeat(400 * 1024) })
    await sync(deps, a, { op: 'push', rows: [0, 1, 2, 3, 4].map(big) })
    await sync(deps, a, { op: 'push', rows: [5, 6, 7, 8, 9].map(big) })
    await sync(deps, a, { op: 'push', rows: [row('small', 1)] })

    const pages: string[][] = []
    let after = 0
    for (;;) {
      const res = await sync(deps, a, { op: 'pull', after, limit: 500 })
      const text = await res.text()
      expect(new TextEncoder().encode(text).byteLength).toBeLessThanOrEqual(SYNC_PULL_MAX_BYTES)
      const rows = (JSON.parse(text) as { rows: { id: string; seq: number }[] }).rows
      if (rows.length === 0) break
      pages.push(rows.map((r) => r.id))
      after = rows[rows.length - 1].seq
    }
    expect(pages).toEqual([
      ['n0', 'n1', 'n2', 'n3', 'n4', 'n5', 'n6'],
      ['n7', 'n8', 'n9', 'small'],
    ])
  })

  it('sends a row larger than SYNC_PULL_MAX_BYTES alone, so a page is never empty while rows follow', async () => {
    const { deps, turso } = setup()
    const a = await signUp(deps, 'account a')
    await sync(deps, a, { op: 'push', rows: [row('n1', 1), row('n2', 1)] })
    turso.db
      .prepare("UPDATE kotoba_account_records SET data = ? WHERE id = 'n2'")
      .all(JSON.stringify({ x: 'a'.repeat(SYNC_PULL_MAX_BYTES) }))
    expect((await pull(deps, a)).map((r) => r.id)).toEqual(['n1'])
    expect((await pull(deps, a, 1)).map((r) => r.id)).toEqual(['n2'])
  })

  it('refuses a push that would take the account past SYNC_ACCOUNT_MAX_ROWS (413), and saves none of it', async () => {
    const { deps, turso } = setup({ ...ENV, SYNC_ACCOUNT_MAX_ROWS: '3' })
    const a = await signUp(deps, 'account a')
    const b = await signUp(deps, 'account b')
    expect((await sync(deps, a, { op: 'push', rows: [row('n1', 1), row('n2', 1, null)] })).status).toBe(200)
    const over = await sync(deps, a, { op: 'push', rows: [row('n1', 2), row('n3', 1), row('n4', 1)] })
    expect(over.status).toBe(413)
    expect((await over.json()) as ApiError).toEqual({
      error: {
        code: 'too_large',
        message: 'This account may keep at most 3 rows and has 2; this push would add 2. Nothing from it was saved.',
      },
    })
    expect((await pull(deps, a)).map((r) => [r.id, r.mod])).toEqual([
      ['n1', 1],
      ['n2', 1],
    ])
    // one new row (twice in the push) and a change: fits
    expect((await sync(deps, a, { op: 'push', rows: [row('n3', 1), row('n3', 2), row('n1', 2)] })).status).toBe(200)
    // full: changes still go through, a new row does not
    expect((await sync(deps, a, { op: 'push', rows: [row('n1', 3), row('n2', 3)] })).status).toBe(200)
    expect((await sync(deps, a, { op: 'push', rows: [row('n4', 1)] })).status).toBe(413)
    expect(turso.db.prepare('SELECT COUNT(*) AS n FROM kotoba_account_records').all()).toEqual([{ n: 3 }])
    // each account has its own count
    expect((await sync(deps, b, { op: 'push', rows: [row('n1', 1), row('n4', 1)] })).status).toBe(200)
  })

  it('counts the rows again when the kept count runs high, instead of refusing', async () => {
    const { deps, turso } = setup({ ...ENV, SYNC_ACCOUNT_MAX_ROWS: '3' })
    const a = await signUp(deps, 'account a')
    await sync(deps, a, { op: 'push', rows: [row('n1', 1)] })
    turso.db.prepare('UPDATE kotoba_account_rows SET n = 3').all() // e.g. a push saved in part, then again
    expect((await sync(deps, a, { op: 'push', rows: [row('n2', 1), row('n3', 1)] })).status).toBe(200)
    expect(turso.db.prepare('SELECT n FROM kotoba_account_rows').all()).toEqual([{ n: 3 }])
  })

  it('reads SYNC_ACCOUNT_MAX_ROWS, else 1000000', () => {
    expect(accountMaxRows({})).toBe(1_000_000)
    expect(accountMaxRows({ SYNC_ACCOUNT_MAX_ROWS: '5000' })).toBe(5000)
    expect(accountMaxRows({ SYNC_ACCOUNT_MAX_ROWS: 'all' })).toBe(1_000_000)
  })

  it(`allows ${SYNC_PER_MINUTE} requests a minute from one address (IPv6 by /64), then 429 with the wait`, async () => {
    const { deps, setNow } = setup()
    const a = await signUp(deps, 'account a')
    setNow(Date.parse('2026-12-15T10:00:23Z'))
    for (let i = 0; i < SYNC_PER_MINUTE; i++) {
      expect((await sync(deps, a, { op: 'init' }, `2001:db8:5:6::${(i + 1).toString(16)}`)).status).toBe(200)
    }
    for (const req of [{ op: 'init' }, { op: 'push', rows: [row('n1', 1)] }, { op: 'pull', after: 0, limit: 10 }]) {
      const limited = await sync(deps, a, req, '2001:db8:5:6:abcd::1')
      expect(limited.status).toBe(429)
      const { error } = (await limited.json()) as ApiError
      expect(error).toEqual({ code: 'rate_limited', message: 'Rate limit reached on requests per minute. Please try again in 37s.' })
      expect(/per day|\(RPD\)|\(TPD\)/i.test(error.message)).toBe(false)
    }
    // an unknown token from that address is limited too
    expect((await sync(deps, 'A'.repeat(43), { op: 'init' }, '2001:db8:5:6::1')).status).toBe(429)
    expect((await pull(deps, a)).length).toBe(0) // the limited push saved nothing (pull from 1.2.3.4)
    expect((await sync(deps, a, { op: 'init' }, '2001:db8:5:7::1')).status).toBe(200)
    setNow(Date.parse('2026-12-15T10:01:00Z'))
    expect((await sync(deps, a, { op: 'init' }, '2001:db8:5:6::1')).status).toBe(200)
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
