import { describe, expect, it } from 'vitest'
import type { AgentKeyResponse } from '../../src/account/protocol.js'
import { isValidRow } from '../../src/db/backup.js'
import type { PushRow, RemoteRow } from '../../src/sync/engine.js'
import { handleAgent } from './agent.js'
import { AGENT_PER_MINUTE, handleAgentKey } from './agentKey.js'
import { handleSync } from './sync.js'
import { bearer, post, setup, signUp } from './testing.js'

const NOW = Date.parse('2026-12-15T18:48:00Z') // 03:48 on the 16th in Tokyo: still the study day of the 15th
const HOUR = 3_600_000

/* eslint-disable @typescript-eslint/no-explicit-any -- the answers are checked field by field */
async function world() {
  const w = setup()
  const token = await signUp(w.deps, 'password A')
  const newKey = async (t = token) =>
    ((await (await handleAgentKey(post('/api/agent-key', { op: 'create' }, bearer(t)), w.deps)).json()) as AgentKeyResponse).key!
  let key = await newKey()
  const sync = async (body: unknown, t = token) => (await (await handleSync(post('/api/sync', body, bearer(t)), w.deps)).json()) as any
  const push = (rows: PushRow[], t = token) => sync({ op: 'push', rows }, t)
  const pull = async (after = 0, t = token) => (await sync({ op: 'pull', after, limit: 500 }, t)).rows as RemoteRow[]
  const agent = async (body: object, k = key) => {
    const res = await handleAgent(post('/api/agent', body, bearer(k)), w.deps)
    return { status: res.status, body: (await res.json()) as any }
  }
  return { ...w, token, newKey, push, pull, agent, setKey: (k: string) => (key = k), getKey: () => key }
}

const deck = (id: string, extra: object = {}): PushRow => ({
  tbl: 'decks', id, data: { id, name: id, archived: false, createdAt: 1, ...extra }, mod: 1, deleted: false,
})
const note = (id: string, deckId: string, front: string, back = 'x'): PushRow => ({
  tbl: 'notes', id, data: { id, deckId, front, back, tags: [], createdAt: 1, updatedAt: 1 }, mod: 1, deleted: false,
})
const card = (id: string, noteId: string, due: number, state = 2, extra: object = {}): PushRow => ({
  tbl: 'cards', id, mod: 1, deleted: false,
  data: {
    id, noteId, suspended: false, ...extra,
    fsrs: { due, stability: 1, difficulty: 1, scheduled_days: 1, learning_steps: 0, reps: 1, lapses: 0, state },
  },
})
const log = (id: string, reviewedAt: number, rating = 3, newNote = false): PushRow => ({
  tbl: 'reviewLogs', id, mod: 1, deleted: false,
  data: { id, cardId: 'c1', deckId: 'N3', rating, reviewedAt, durationMs: 60_000, mode: 'srs', newNote, fsrsLog: { state: 2 } },
})

const add = (words: object[], extra: object = {}) => ({ op: 'call', tool: 'add_words', args: { deck: 'N3', words, ...extra } })
const NEKO = { front: '猫', back: 'ねこ · con mèo' }

describe('/api/agent-key', () => {
  it('needs the account; a new key replaces the old one; revoking closes the door', async () => {
    const w = await world()
    expect((await handleAgentKey(post('/api/agent-key', { op: 'create' }), w.deps)).status).toBe(401)
    const old = w.getKey()
    expect((await w.agent({ op: 'manifest' })).status).toBe(200)
    w.setKey(await w.newKey())
    expect((await w.agent({ op: 'manifest' })).status).toBe(200)
    expect((await w.agent({ op: 'manifest' }, old)).status).toBe(401)
    await handleAgentKey(post('/api/agent-key', { op: 'revoke' }, bearer(w.token)), w.deps)
    expect((await w.agent({ op: 'manifest' })).status).toBe(401)
  })

  it('the key is not stored, and does not open the sync; the account token does not open the agent', async () => {
    const w = await world()
    const rows = JSON.stringify(w.turso.db.prepare('SELECT * FROM kotoba_agent_keys').all())
    expect(rows).not.toContain(w.getKey())
    expect((await handleSync(post('/api/sync', { op: 'init' }, bearer(w.getKey())), w.deps)).status).toBe(401)
    expect((await w.agent({ op: 'manifest' }, w.token)).status).toBe(401)
  })

  it('limits the requests a minute', async () => {
    const w = await world()
    for (let i = 0; i < AGENT_PER_MINUTE; i++) await w.agent({ op: 'nope' })
    expect((await w.agent({ op: 'manifest' })).status).toBe(429)
  })
})

describe('/api/agent reading', () => {
  it('counts due cards as the app does: not new, suspended, buried, or in an archived deck', async () => {
    const w = await world()
    await w.push([
      deck('N3'), deck('Bài 1', { parentId: 'N3' }), deck('old', { archived: true }),
      ...['1', '2', '3', '4', '5', '6'].map((n) => note(`n${n}`, n === '6' ? 'old' : 'Bài 1', `từ${n}`)),
      card('c1', 'n1', NOW - HOUR),
      card('c2', 'n2', NOW + 24 * HOUR),
      card('c3', 'n3', NOW - HOUR, 0),
      card('c4', 'n4', NOW - HOUR, 2, { suspended: true }),
      card('c5', 'n5', NOW - HOUR, 2, { buriedUntil: NOW + HOUR }),
      card('c6', 'n6', NOW - HOUR),
    ])
    const { body } = await w.agent({ op: 'call', tool: 'get_overview' })
    expect(body.data).toMatchObject({ today: '2026-12-15', due: 1, newWaiting: 1, totalWords: 6 })
    expect(body.data.decks.map((d: any) => d.path)).toEqual(['N3', 'N3 › Bài 1'])
  })

  it('puts reviews on study days in the time zone asked for', async () => {
    const w = await world()
    await w.push([
      log('l1', Date.parse('2026-12-14T18:59:00Z')), // 03:59 on the 15th in Tokyo: study day 14
      log('l2', Date.parse('2026-12-14T19:00:00Z'), 1), // 04:00: study day 15
      log('l3', NOW, 3, true),
    ])
    const tokyo = await w.agent({ op: 'call', tool: 'get_stats', args: { from: '2026-12-14', to: '2026-12-15' }, tz: 'Asia/Tokyo' })
    expect(tokyo.body.data).toMatchObject({ reviews: 3, newWords: 1, accuracyPct: 67, minutes: 3, daysStudied: 2 })
    expect(tokyo.body.data.perDay.map((p: any) => p.value)).toEqual([1, 2])
    const hanoi = await w.agent({ op: 'call', tool: 'get_stats', args: { from: '2026-12-14', to: '2026-12-15' }, tz: 'Asia/Ho_Chi_Minh' })
    expect(hanoi.body.data.perDay.map((p: any) => p.value)).toEqual([2, 1])
    expect((await w.agent({ op: 'manifest', tz: 'Mars' })).status).toBe(400)
    expect((await w.agent({ op: 'call', tool: 'get_stats', args: { from: '2026-12-15', to: '2026-12-14' } })).status).toBe(400)
  })

  it('lists the words forgotten most, and the newest', async () => {
    const w = await world()
    const at = (id: string, createdAt: number) => { const n = note(id, 'N3', id); return { ...n, data: { ...(n.data as object), createdAt } } }
    const lapsed = (id: string, noteId: string, lapses: number) => {
      const k = card(id, noteId, NOW)
      return { ...k, data: { ...(k.data as any), fsrs: { ...(k.data as any).fsrs, lapses } } }
    }
    await w.push([deck('N3'), at('a', NOW - 48 * HOUR), at('b', NOW), at('c', NOW - 24 * HOUR), lapsed('c1', 'a', 2), lapsed('c2', 'c', 5), lapsed('c3', 'b', 0)])
    const list = async (sort: string) => (await w.agent({ op: 'call', tool: 'search_words', args: { sort } })).body
    expect((await list('forgotten')).data.words.map((x: any) => [x.front, x.forgotten])).toEqual([['c', 5], ['a', 2]])
    expect((await list('newest')).data.words.map((x: any) => [x.front, x.added])).toEqual([['b', '2026-12-16'], ['c', '2026-12-15'], ['a', '2026-12-14']])
    expect((await w.agent({ op: 'call', tool: 'search_words', args: { sort: 'x' } })).status).toBe(400)
  })

  it('never reads another account', async () => {
    const w = await world()
    const b = await signUp(w.deps, 'password B')
    await w.push([deck('N3'), note('n1', 'N3', '秘密')], b)
    const { body } = await w.agent({ op: 'call', tool: 'search_words', args: { query: '秘密' } })
    expect(body.data.total).toBe(0)
  })
})

describe('/api/agent writing', () => {
  const ID = '0c7a3f6e-0f0f-4c43-9d5b-6d1f5a1d2b11'
  const execute = (p: { kind: string; input: object }, idempotencyKey = ID) => ({ op: 'execute', kind: p.kind, input: p.input, idempotencyKey })

  it('proposes without writing, skips words already there, then a device pulls rows its sync accepts', async () => {
    const w = await world()
    await w.push([deck('N3'), note('n1', 'N3', '犬')])
    const before = await w.pull()
    const { body } = await w.agent(add([NEKO, { front: '犬', back: 'いぬ' }, NEKO]))
    expect(body.proposal.title).toBe('Thêm 1 từ vào N3')
    expect(await w.pull()).toEqual(before)

    expect((await w.agent(execute(body.proposal))).status).toBe(200)
    const rows = await w.pull(before.at(-1)!.seq)
    expect(rows.map((r) => r.tbl).sort()).toEqual(['cards', 'notes'])
    for (const r of rows) expect(isValidRow(r.tbl as 'notes', r.data)).toBe(true)
    expect(rows.find((r) => r.tbl === 'notes')!.data).toMatchObject({ front: '猫', deckId: 'N3', source: 'agent' })
  })

  it('a repeated execute adds nothing and keeps what the learner changed since', async () => {
    const w = await world()
    await w.push([deck('N3')])
    const { body } = await w.agent(add([NEKO]))
    await w.agent(execute(body.proposal))
    const n = (await w.pull()).find((r) => r.tbl === 'notes')!
    await w.push([{ tbl: 'notes', id: n.id, data: { ...(n.data as object), back: 'sửa' }, mod: n.mod + 5, deleted: false }])
    w.setNow(NOW + HOUR)
    expect((await w.agent(execute(body.proposal))).status).toBe(200)
    const notes = (await w.pull()).filter((r) => r.tbl === 'notes')
    expect(notes).toHaveLength(1)
    expect(notes[0].data).toMatchObject({ back: 'sửa' })
  })

  it('undo removes the words and the deck made for them', async () => {
    const w = await world()
    expect((await w.agent(add([NEKO]))).status).toBe(400) // no such deck
    const { body } = await w.agent(add([NEKO], { createDeck: true }))
    const done = await w.agent(execute(body.proposal))
    expect((await w.agent({ op: 'undo', ...done.body.undo })).status).toBe(200)
    const rows = await w.pull()
    expect(rows).toHaveLength(3)
    expect(rows.every((r) => r.deleted)).toBe(true)
  })

  it('undo refuses once a word was studied, and cannot name words the hub did not add', async () => {
    const w = await world()
    await w.push([deck('N3')])
    const { body } = await w.agent(add([NEKO]))
    const done = await w.agent(execute(body.proposal))
    const c = (await w.pull()).find((r) => r.tbl === 'cards')!
    await w.push([{ ...c, data: { ...(c.data as object), fsrs: { ...(c.data as any).fsrs, state: 1 } }, mod: c.mod + 1 }])
    expect((await w.agent({ op: 'undo', ...done.body.undo })).status).toBe(409)
    await w.push([note(ID, 'N3', 'của tôi')])
    const forged = await w.agent({ op: 'undo', kind: 'addWords', input: { noteIds: [ID], cardIds: [ID] } })
    expect(forged.status).toBe(409)
  })

  it('edits a word, undoes it, and refuses when it changed meanwhile', async () => {
    const w = await world()
    await w.push([deck('N3'), note('n1', 'N3', '犬', 'cũ')])
    const edit = { op: 'call', tool: 'edit_word', args: { id: 'n1', back: 'いぬ · con chó' } }
    const { body } = await w.agent(edit)
    const done = await w.agent(execute(body.proposal))
    const back = async () => ((await w.pull()).find((r) => r.id === 'n1')!.data as any).back
    expect(await back()).toBe('いぬ · con chó')
    expect((await w.agent({ op: 'undo', ...done.body.undo })).status).toBe(200)
    expect(await back()).toBe('cũ')
    expect((await w.agent(execute(body.proposal))).status).toBe(409)
  })
})
