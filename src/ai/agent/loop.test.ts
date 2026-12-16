import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDb, type KotobaDB } from '../../db/db'
import { createDeck } from '../../db/decks'
import { addNote } from '../../db/notes'
import { newId } from '../../lib/ids'
import { setAccount } from '../../account/account'
import { setAiFetch } from '../client'
import type { ChatMessage } from '../types'
import { historyBytes, IMAGE_ONLY_TEXT, MAX_STEPS, recentHistory, resolve, send, type AgentSession } from './loop'
import { TOOL_BY_NAME } from './tools'

let d: KotobaDB
let session: AgentSession
let requests: { messages: ChatMessage[]; tools: unknown[] }[]
let sentTo: { url: string; init: RequestInit }[]

type Reply = { content?: string; calls?: [string, object][] } | Response

/** The AI answering with `replies` in order: text, or tool calls [name, args]. */
function script(...replies: Reply[]) {
  requests = []
  sentTo = []
  let n = 0
  setAiFetch(async (u, init) => {
    requests.push(JSON.parse(init!.body as string))
    sentTo.push({ url: String(u), init: init! })
    const r = replies[n++]
    if (!r) throw new Error('no more scripted replies')
    if (r instanceof Response) return r
    const tool_calls = r.calls?.map(([name, args], i) => ({ id: `c${n}-${i}`, type: 'function', function: { name, arguments: JSON.stringify(args) } }))
    return new Response(JSON.stringify({ choices: [{ message: { content: r.content ?? null, tool_calls }, finish_reason: tool_calls ? 'tool_calls' : 'stop' }] }), { status: 200 })
  })
}

beforeEach(async () => {
  localStorage.clear()
  setAccount({ token: 't'.repeat(24), legacy: false })
  d = createDb(`t-${newId()}`)
  session = { d, messages: [] }
})
afterEach(() => {
  setAiFetch()
  vi.useRealTimers()
})

describe('Trợ lý loop', () => {
  it('answers in text without tools in one call; the system prompt lists the decks and the tools go along', async () => {
    const deck = await createDeck(d, { name: 'N5' })
    script({ content: '用意 là chuẩn bị sẵn đồ.' })
    const out = await send(session, 'Phân biệt 用意 và 準備')
    expect(out).toEqual({ text: '用意 là chuẩn bị sẵn đồ.', done: [] })
    expect(requests).toHaveLength(1)
    expect(requests[0].messages[0].role).toBe('system')
    expect(requests[0].messages[0].content).toContain(`N5 (id ${deck.id}, 0 cards)`)
    expect(requests[0].tools.length).toBeGreaterThan(10)
    expect(requests[0].messages.at(-1)).toEqual({ role: 'user', content: 'Phân biệt 用意 và 準備' })
    expect(sentTo[0].url).toBe('/api/ai')
    expect((sentTo[0].init.headers as Record<string, string>).Authorization).toBe(`Bearer ${'t'.repeat(24)}`)
    expect(requests[0]).not.toHaveProperty('model')
    expect(requests[0]).toMatchObject({ tool_choice: 'auto', stream: false })
  })

  it('runs the tools the model asks for, sends the results back, and collects what was done', async () => {
    const deck = await createDeck(d, { name: 'N5' })
    script(
      { calls: [['add_cards', { deckId: deck.id, cards: [{ front: '猫', back: 'ねこ · con mèo' }] }]] },
      { content: 'Đã thêm 猫 vào N5.' },
    )
    const out = await send(session, 'thêm 猫 vào N5')
    expect(out).toEqual({ text: 'Đã thêm 猫 vào N5.', done: ['Thêm 1 thẻ vào N5: 猫'] })
    expect(await d.notes.count()).toBe(1)
    const toolMsg = requests[1].messages.find((m) => m.role === 'tool')!
    expect(JSON.parse((toolMsg as { content: string }).content)).toMatchObject({ deck: 'N5', added: [{ front: '猫' }] })
  })

  it('a wrong call goes back to the model as an error so it can fix it', async () => {
    script({ calls: [['card_action', { action: 'star', ids: ['missing'] }]] }, { calls: [['no_such_tool', {}]] }, { content: 'Không tìm thấy thẻ đó.' })
    const out = await send(session, 'gắn sao thẻ x')
    expect(out.text).toBe('Không tìm thấy thẻ đó.')
    const errors = requests[2].messages.filter((m) => m.role === 'tool').map((m) => JSON.parse((m as { content: string }).content))
    expect(errors).toEqual([{ error: expect.stringContaining('Không có thẻ với id: missing') }, { error: 'Không có công cụ no_such_tool.' }])
  })

  it('danger work waits for confirmation: nothing is deleted until approved, then the model goes on', async () => {
    const deck = await createDeck(d, { name: 'Bài 3' })
    await addNote(d, deck.id, { front: '猫', back: 'ねこ' })
    script({ calls: [['deck_action', { action: 'delete', deckId: deck.id }]] }, { content: 'Đã xóa tập Bài 3.' })
    const out = await send(session, 'xóa tập Bài 3')
    expect(out.pending?.summary).toBe('Xóa tập "Bài 3" và 1 thẻ trong đó (cả tập con và tiến độ học)')
    expect(requests).toHaveLength(1)
    expect(await d.decks.count()).toBe(1)

    const after = await resolve(session, out.pending!, true)
    expect(after).toEqual({ text: 'Đã xóa tập Bài 3.', done: ['Xóa tập Bài 3'] })
    expect(await d.decks.count()).toBe(0)
  })

  it('Hủy keeps the data and tells the model it was cancelled', async () => {
    const deck = await createDeck(d, { name: 'Bài 3' })
    script({ calls: [['deck_action', { action: 'delete', deckId: deck.id }]] }, { content: 'Được, mình không xóa.' })
    const out = await send(session, 'xóa tập Bài 3')
    const after = await resolve(session, out.pending!, false)
    expect(after.text).toBe('Được, mình không xóa.')
    expect(await d.decks.count()).toBe(1)
    const tool = requests[1].messages.find((m) => m.role === 'tool') as { content: string }
    expect(JSON.parse(tool.content)).toEqual({ cancelled: expect.stringContaining('Hủy') })
  })

  it('open_screen hands the route to the page', async () => {
    script({ calls: [['open_screen', { screen: 'stats' }]] }, { content: 'Mở Thống kê.' })
    expect((await send(session, 'mở thống kê')).navigate).toBe('/stats')
  })

  it(`stops after ${MAX_STEPS} model calls in one message`, async () => {
    script(...Array.from({ length: MAX_STEPS }, () => ({ calls: [['get_overview', {}]] as [string, object][] })))
    const out = await send(session, 'lặp mãi')
    expect(requests).toHaveLength(MAX_STEPS)
    expect(out.text).toContain('dừng ở đây')
  })

  it('waits out a short per-minute rate limit, then goes on', async () => {
    vi.useFakeTimers()
    const limited = new Response(JSON.stringify({ error: { message: 'Rate limit reached on tokens per minute (TPM). Please try again in 4s.' } }), { status: 429 })
    script(limited, { content: 'Xong.' })
    const waits: number[] = []
    const p = send(session, 'chào', { onWait: (ms) => waits.push(ms) })
    await vi.advanceTimersByTimeAsync(5000)
    expect(await p).toEqual({ text: 'Xong.', done: [] })
    expect(waits).toEqual([4500, 0])
  })

  it('a daily limit is reported, not waited out', async () => {
    script(new Response(JSON.stringify({ error: { message: 'Rate limit reached on requests per day (RPD). Please try again in 3h2m.' } }), { status: 429 }))
    await expect(send(session, 'chào')).rejects.toMatchObject({ kind: 'rate_limit', daily: true })
  })

  it('history keeps the newest messages that fit, starting at a learner message', () => {
    const long = 'x'.repeat(3000)
    const messages: ChatMessage[] = []
    for (let i = 0; i < 10; i++) messages.push({ role: 'user', content: `${i}${long}` }, { role: 'assistant', content: long })
    const kept = recentHistory(messages, 20_000)
    expect(kept[0].role).toBe('user')
    expect(kept.length).toBeLessThan(messages.length)
    expect(kept.at(-1)).toBe(messages.at(-1))
    expect(recentHistory([{ role: 'user', content: 'y'.repeat(30_000) }], 20_000)).toHaveLength(1)
  })

  it('sends pictures with the message, and with every step of that turn', async () => {
    const deck = await createDeck(d, { name: 'N5' })
    const pic = `data:image/jpeg;base64,${'A'.repeat(200_000)}`
    script({ calls: [['add_cards', { deckId: deck.id, cards: [{ front: '駅', back: 'えき · nhà ga' }] }]] }, { content: 'Đã thêm 駅.' })
    const out = await send(session, 'Thêm từ trong ảnh vào N5', {}, [pic])
    expect(out.text).toBe('Đã thêm 駅.')
    const withPicture = {
      role: 'user',
      content: [
        { type: 'text', text: 'Thêm từ trong ảnh vào N5' },
        { type: 'image_url', image_url: { url: pic } },
      ],
    }
    expect(requests[0].messages[1]).toEqual(withPicture)
    expect(requests[1].messages[1]).toEqual(withPicture)
    expect(requests[0].messages[0].content).toContain('attach pictures')
  })

  it('pictures beyond what the server takes are refused before sending', async () => {
    script({ content: 'không tới đây' })
    const pics = ['a', 'b', 'c', 'd', 'e'].map((c) => `data:image/jpeg;base64,${c.repeat(999_000)}`)
    await expect(send(session, 'đọc', {}, pics)).rejects.toMatchObject({ kind: 'too_long' })
    expect(requests).toHaveLength(0)
  })

  it('a message of only pictures asks the model to look at them', async () => {
    script({ content: 'Đây là biển 駅.' })
    await send(session, '', {}, ['data:image/jpeg;base64,AAAA'])
    expect(requests[0].messages.at(-1)).toEqual({
      role: 'user',
      content: [
        { type: 'text', text: IMAGE_ONLY_TEXT },
        { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,AAAA' } },
      ],
    })
  })

  it('history: older messages lose their pictures (a note stays), and a picture counts as a small fixed cost', async () => {
    const pic = `data:image/jpeg;base64,${'A'.repeat(500_000)}`
    const first: ChatMessage = {
      role: 'user',
      content: [
        { type: 'text', text: 'Đọc ảnh' },
        { type: 'image_url', image_url: { url: pic } },
        { type: 'image_url', image_url: { url: pic } },
      ],
    }
    const newest: ChatMessage = { role: 'user', content: [{ type: 'text', text: 'Còn ảnh này?' }, { type: 'image_url', image_url: { url: pic } }] }
    const messages: ChatMessage[] = [first, { role: 'assistant', content: 'Đó là 駅.' }, newest]
    const kept = recentHistory(messages, 20_000)
    expect(kept).toHaveLength(3)
    expect(kept[0]).toEqual({ role: 'user', content: 'Đọc ảnh\n[2 ảnh đã gửi trước đó]' })
    expect(kept[2]).toBe(newest)
    expect(historyBytes(newest)).toBeLessThan(2_000)
    expect(messages[0]).toBe(first)
  })

  it('Dừng while tools run: the calls not run are answered as cancelled, so the next message is valid', async () => {
    const deck = await createDeck(d, { name: 'Bài 3' })
    const ctrl = new AbortController()
    requests = []
    let n = 0
    setAiFetch(async (_u, init) => {
      requests.push(JSON.parse(init!.body as string))
      n++
      if (n === 1) {
        const calls = [['get_overview', {}], ['deck_action', { action: 'delete', deckId: deck.id }]].map(([name, args], i) => ({
          id: `c${i}`, type: 'function', function: { name, arguments: JSON.stringify(args) },
        }))
        return new Response(JSON.stringify({ choices: [{ message: { content: null, tool_calls: calls }, finish_reason: 'tool_calls' }] }))
      }
      return new Response(JSON.stringify({ choices: [{ message: { content: 'Chào.' }, finish_reason: 'stop' }] }))
    })
    // The learner presses Dừng while the first tool (get_overview) runs.
    const overview = TOOL_BY_NAME.get('get_overview')!
    const original = overview.run
    const spy = vi.spyOn(overview, 'run').mockImplementation(async (args, db) => {
      ctrl.abort()
      return original(args, db)
    })
    await expect(send(session, 'xem rồi xóa', { signal: ctrl.signal })).rejects.toMatchObject({ kind: 'aborted' })
    spy.mockRestore()
    expect(session.messages.filter((m) => m.role === 'tool')).toHaveLength(2) // overview ran, delete cancelled
    expect(await d.decks.count()).toBe(1)
    await send(session, 'chào')
    const msgs = requests.at(-1)!.messages
    const asked = msgs.flatMap((m) => ('tool_calls' in m && m.tool_calls ? m.tool_calls.map((c) => c.id) : []))
    const answered = msgs.flatMap((m) => (m.role === 'tool' ? [m.tool_call_id] : []))
    expect(answered.sort()).toEqual(asked.sort())
  })

  it('Hủy also drops the work queued after the danger call', async () => {
    const deck = await createDeck(d, { name: 'Bài 3' })
    script({ calls: [['deck_action', { action: 'delete', deckId: deck.id }], ['deck_action', { action: 'create', name: 'Bài 4' }]] }, { content: 'Không làm gì cả.' })
    const out = await send(session, 'xóa Bài 3 rồi tạo Bài 4')
    await resolve(session, out.pending!, false)
    expect((await d.decks.toArray()).map((x) => x.name)).toEqual(['Bài 3'])
  })

  it('a card whose data changed while waiting is asked again with the new numbers', async () => {
    const deck = await createDeck(d, { name: 'Bài 3' })
    script({ calls: [['deck_action', { action: 'delete', deckId: deck.id }]] })
    const out = await send(session, 'xóa Bài 3')
    expect(out.pending!.summary).toContain('0 thẻ')
    await addNote(d, deck.id, { front: '猫', back: 'ねこ' })
    const again = await resolve(session, out.pending!, true)
    expect(again.pending!.summary).toContain('1 thẻ')
    expect(await d.decks.count()).toBe(1)
  })

  it('thinking in <think> is not shown', async () => {
    script({ content: '<think>hmm, the user greets</think>Chào bạn!' })
    expect((await send(session, 'chào')).text).toBe('Chào bạn!')
  })

  it('a turn of big tool results is shortened to fit instead of failing', () => {
    const big = 'x'.repeat(3000)
    const turn: ChatMessage[] = [{ role: 'user', content: 'tìm' }]
    for (let i = 0; i < 10; i++) {
      turn.push({ role: 'assistant', content: null, tool_calls: [{ id: `t${i}`, type: 'function', function: { name: 'search_cards', arguments: '{}' } }] })
      turn.push({ role: 'tool', tool_call_id: `t${i}`, content: big })
    }
    const kept = recentHistory(turn, 20_000)
    expect(kept).toHaveLength(turn.length)
    expect(new TextEncoder().encode(JSON.stringify(kept)).length).toBeLessThanOrEqual(20_000)
  })
})
