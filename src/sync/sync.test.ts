import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getAccount, page, setAccount } from '../account/account'
import { createDb, setDb, type KotobaDB } from '../db/db'
import { createDeck } from '../db/decks'
import { addNote } from '../db/notes'
import { newId } from '../lib/ids'
import { accountRemote } from './accountRemote'
import { SyncStateDb } from './engine'
import { fakeAccountServer } from './fakeAccountServer'
import { awaitsFirstPull, getSyncStatus, pendingChanges, remoteMarker, resetSyncForTest, startSync, syncNow } from './sync'
import { SyncError } from './turso'

let server: ReturnType<typeof fakeAccountServer>
const reload = vi.fn()
const realReload = page.reload

/** Lets the hooks' writes (after each commit) land. */
const settle = () => new Promise((r) => setTimeout(r, 20))

function signIn(password: string, legacy = false): string {
  const token = server.tokenOf(password) ?? server.create(password)
  setAccount({ token, legacy })
  return token
}

async function freshDb(): Promise<KotobaDB> {
  const d = createDb(`t-${newId()}`)
  setDb(d)
  return d
}

async function withN2(d: KotobaDB) {
  const deck = await createDeck(d, { name: 'N2' })
  await addNote(d, deck.id, { front: '潰す', back: 'つぶす' })
  return deck
}

beforeEach(() => {
  localStorage.clear()
  server = fakeAccountServer()
  resetSyncForTest(server.fetch)
  reload.mockReset()
  page.reload = reload
})

afterEach(() => {
  page.reload = realReload
})

describe('sync with the account', () => {
  it('does nothing while signed out', async () => {
    await withN2(await freshDb())
    await syncNow()
    expect(server.calls).toHaveLength(0)
    expect(await pendingChanges()).toBe(0)
  })

  it('first sync sends everything already on the device; a new device of the account pulls it all', async () => {
    const pc = await freshDb()
    await withN2(pc)
    const token = signIn('mật-khẩu-chủ-app', true)
    await syncNow()
    expect(getSyncStatus()).toMatchObject({ syncing: false, error: undefined, lastAt: expect.any(Number) })
    expect(server.tablesOf(token)).toEqual(['decks', 'notes', 'cards'])
    expect(server.calls.every((c) => c.url === '/api/sync' && c.auth === `Bearer ${token}`)).toBe(true)
    // Pulls until a page comes back empty.
    expect(server.calls.map((c) => (c.body as { op: string }).op)).toEqual(['init', 'push', 'pull', 'pull'])

    resetSyncForTest(server.fetch)
    const phone = await freshDb()
    await syncNow()
    expect((await phone.notes.toArray()).map((n) => n.front)).toEqual(['潰す'])
    expect(await phone.cards.count()).toBe(1)
  })

  it('a device that synced elsewhere before (old Turso cursor, nothing dirty) starts over for the account', async () => {
    const d = await freshDb()
    await withN2(d)
    // What the pasted-Turso sync left: a cursor far ahead and every record marked as sent.
    const state = new SyncStateDb(`${d.name}-sync`)
    await state.meta.put({ key: 'cursor', value: 999 })
    const notes = await d.notes.toArray()
    await state.state.put({ k: `notes:${notes[0].id}`, tbl: 'notes', id: notes[0].id, mod: 1, dirty: 0, deleted: 0 })
    localStorage.setItem('kotoba.sync', JSON.stringify({ url: 'libsql://x.turso.io', token: 't' }))
    localStorage.setItem('kotoba.sync.lastAt', '5')

    const token = signIn('mật-khẩu-chủ-app', true)
    startSync()
    await vi.waitFor(() => expect(server.tablesOf(token)).toEqual(['decks', 'notes', 'cards']))
    expect(localStorage.getItem('kotoba.sync')).toBeNull()
    expect(localStorage.getItem('kotoba.sync.lastAt')).toBeNull()
    expect((await state.meta.get('remote'))?.value).toBe(remoteMarker(getAccount()!))
    expect((await state.meta.get('cursor'))?.value).not.toBe(999)
  })

  it('an empty device waits for the first pull of its account; one with decks, or synced before, does not', async () => {
    await freshDb()
    expect(await awaitsFirstPull()).toBe(false) // signed out
    signIn('pw-wait')
    expect(await awaitsFirstPull()).toBe(true)
    await syncNow()
    expect(await awaitsFirstPull()).toBe(false)

    resetSyncForTest(server.fetch)
    await withN2(await freshDb())
    expect(await awaitsFirstPull()).toBe(false)
  })

  it('later syncs send only what changed', async () => {
    const d = await freshDb()
    const deck = await withN2(d)
    signIn('pw-one')
    await syncNow()
    server.calls.length = 0
    await addNote(d, deck.id, { front: '粗末', back: 'そまつ' })
    await settle()
    expect(await pendingChanges()).toBe(2)
    await syncNow()
    const push = server.calls.find((c) => (c.body as { op: string }).op === 'push')!.body as { rows: { tbl: string }[] }
    expect(push.rows.map((r) => r.tbl)).toEqual(['notes', 'cards'])
    expect(await pendingChanges()).toBe(0)
  })

  it('two accounts never see each other’s records', async () => {
    const a = await freshDb()
    await withN2(a)
    const ta = signIn('alpha')
    await syncNow()

    resetSyncForTest(server.fetch)
    const b = await freshDb()
    const tb = signIn('bravo')
    await syncNow()
    expect(await b.notes.count()).toBe(0)
    expect(server.tablesOf(tb)).toEqual([])
    expect(server.tablesOf(ta)).toHaveLength(3)
  })

  it('a refused token (401) signs this device out and starts the app again', async () => {
    await withN2(await freshDb())
    const token = signIn('gone')
    server.forget(token)
    await syncNow()
    expect(getAccount()).toBeNull()
    expect(reload).toHaveBeenCalledTimes(1)
    expect(getSyncStatus().error).toBe('Phiên đăng nhập không còn hợp lệ. Hãy đăng nhập lại.')
  })

  it('a record too large for the server stays here, does not hold up the rest, and says so', async () => {
    server = fakeAccountServer({ rowMax: 50_000 })
    resetSyncForTest(server.fetch)
    const d = await freshDb()
    const deck = await withN2(d)
    const big = await addNote(d, deck.id, { front: '絵', back: 'tranh' })
    await d.notes.update(big.id, { image: `data:image/png;base64,${'A'.repeat(60_000)}` })
    await settle()
    const token = signIn('pw-image')
    await syncNow()
    expect(getSyncStatus()).toMatchObject({ error: undefined, lastAt: expect.any(Number) })
    expect(getSyncStatus().note).toBe('1 thẻ quá lớn (có ảnh cũ) không đồng bộ được; chúng vẫn ở trên máy này.')
    expect(server.rowsOf(token).map((r) => `${r.tbl}:${r.id}`)).not.toContain(`notes:${big.id}`)
    expect(server.tablesOf(token)).toEqual(['decks', 'notes', 'cards', 'cards'])
    expect(await pendingChanges()).toBe(0)

    // Not sent again on the next sync…
    server.calls.length = 0
    await syncNow()
    expect(server.calls.map((c) => (c.body as { op: string }).op)).toEqual(['init', 'pull'])
    expect(getSyncStatus().note).toMatch(/^1 thẻ quá lớn/)

    // …until it changes: without the big image it goes up, and the note is gone.
    await d.notes.update(big.id, { image: undefined })
    await settle()
    expect(await pendingChanges()).toBe(1)
    await syncNow()
    expect(server.rowsOf(token).map((r) => `${r.tbl}:${r.id}`)).toContain(`notes:${big.id}`)
    expect(getSyncStatus().note).toBeUndefined()
  })

  it('pulls every page, even a short one the server cut by size', async () => {
    // Pages end once they pass 400 bytes: far fewer rows than the 500 asked for, with more to come.
    server = fakeAccountServer({ pageBytes: 400 })
    resetSyncForTest(server.fetch)
    const pc = await freshDb()
    const deck = await withN2(pc)
    for (let i = 0; i < 4; i++) await addNote(pc, deck.id, { front: `語${i}`, back: 'nghĩa'.repeat(50) })
    const token = signIn('pw-pages')
    await syncNow()
    expect(server.rowsOf(token)).toHaveLength(11)

    resetSyncForTest(server.fetch)
    const phone = await freshDb()
    server.calls.length = 0
    await syncNow()
    const pulls = server.calls.filter((c) => (c.body as { op: string }).op === 'pull')
    expect(pulls.length).toBeGreaterThan(2)
    expect(await phone.notes.count()).toBe(5)
    expect(await phone.cards.count()).toBe(5)
    expect(await phone.decks.count()).toBe(1)
  })

  it('no network: a Vietnamese error in the status, and the changes wait', async () => {
    await withN2(await freshDb())
    signIn('pw-off')
    server.setOffline(true)
    await syncNow()
    expect(getSyncStatus()).toMatchObject({ syncing: false, error: 'Không kết nối được máy chủ. Hãy kiểm tra mạng.' })
    expect(await pendingChanges()).toBe(3)
    server.setOffline(false)
    await syncNow()
    expect(getSyncStatus().error).toBeUndefined()
    expect(await pendingChanges()).toBe(0)
  })
})

describe('accountRemote', () => {
  const reply = (status: number, body: unknown = {}) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch

  it('maps the server’s errors to Vietnamese', async () => {
    signIn('pw-err')
    await expect(accountRemote(reply(503)).init()).rejects.toThrow('Máy chủ chưa được cấu hình')
    await expect(accountRemote(reply(429)).init()).rejects.toThrow('thử lại sau ít phút')
    await expect(accountRemote(reply(502)).init()).rejects.toThrow('Máy chủ trả lỗi 502')
    await expect(accountRemote(reply(200, { nope: 1 })).pull(0, 10)).rejects.toThrow(SyncError)
    expect(reload).not.toHaveBeenCalled()
  })

  it('refuses to call while signed out', async () => {
    await expect(accountRemote(server.fetch).init()).rejects.toThrow('Chưa đăng nhập.')
    expect(server.calls).toHaveLength(0)
  })

  it('a record the server refuses on its own (413) is skipped; a larger push is split until it is alone', async () => {
    server = fakeAccountServer({ bodyMax: 2000 })
    const token = signIn('pw-413')
    const row = (id: string, size: number) => ({ tbl: 'notes' as const, id, data: { id, back: 'x'.repeat(size) }, mod: 1, deleted: false })
    const result = await accountRemote(server.fetch).push([row('a', 100), row('b', 3000), row('c', 100), row('d', 100)])
    expect(result).toEqual({ skipped: [{ tbl: 'notes', id: 'b' }] })
    expect(server.rowsOf(token).map((r) => r.id).sort()).toEqual(['a', 'c', 'd'])
  })

  it('a record larger than any request is skipped without sending it', async () => {
    signIn('pw-huge')
    const huge = { tbl: 'notes' as const, id: 'h', data: { id: 'h', image: 'A'.repeat(4_300_000) }, mod: 1, deleted: false }
    expect(await accountRemote(server.fetch).push([huge])).toEqual({ skipped: [{ tbl: 'notes', id: 'h' }] })
    expect(server.calls).toHaveLength(0)
  })

  it('reads the optional skipped list defensively: only rows it sent count', async () => {
    signIn('pw-skip')
    const rows = [{ tbl: 'notes' as const, id: 'n1', data: { id: 'n1' }, mod: 1, deleted: false }]
    const push = (body: unknown) => accountRemote(reply(200, body)).push(rows)
    expect(await push({ ok: true })).toEqual({ skipped: [] })
    expect(await push({ ok: true, skipped: 'nope' })).toEqual({ skipped: [] })
    expect(await push({ ok: true, skipped: [null, 3, { tbl: 'notes', id: 'other' }, { tbl: 'cards', id: 'n1' }] })).toEqual({ skipped: [] })
    expect(await push({ ok: true, skipped: [{ tbl: 'notes', id: 'n1' }] })).toEqual({ skipped: [{ tbl: 'notes', id: 'n1' }] })
  })

  it('splits a push that would be larger than the server takes', async () => {
    const token = signIn('pw-big')
    const big = 'あ'.repeat(170_000) // ~510 kB in UTF-8, under the server's per-record cap
    const rows = Array.from({ length: 8 }, (_, i) => ({ tbl: 'notes' as const, id: `n${i}`, data: { id: `n${i}`, back: big }, mod: 1, deleted: false }))
    await accountRemote(server.fetch).push(rows)
    expect(server.calls.filter((c) => (c.body as { op: string }).op === 'push')).toHaveLength(2)
    expect(server.rowsOf(token)).toHaveLength(8)
  })

  it('the account row cap is reported, not mistaken for oversized records', async () => {
    signIn('pw-cap')
    const rows = [0, 1].map((i) => ({ tbl: 'notes' as const, id: `c${i}`, data: { id: `c${i}` }, mod: 1, deleted: false }))
    const capped = reply(413, { error: { code: 'too_large', message: 'This account may keep at most 200000 rows and has 200000; this push would add 2. Nothing from it was saved.' } })
    await expect(accountRemote(capped).push(rows)).rejects.toThrow(/đầy dung lượng.*200\.000/)
  })
})
