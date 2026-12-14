// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { AI_MODEL, type ApiError } from '../../src/account/protocol.js'
import { parseWait } from '../../src/ai/groq.js'
import { dailyLimit, GROQ_ENDPOINT, handleAi, untilUtcMidnight } from './ai.js'
import type { Deps } from './http.js'
import { bearer, ENV, post, setup, signUp } from './testing.js'

const OK = JSON.stringify({ id: 'chatcmpl-1', choices: [{ index: 0, message: { role: 'assistant', content: 'xin chào' } }] })

/** The functions' deps with a fake Groq in front of the fake Turso. */
function withGroq(env: Record<string, string | undefined> = ENV) {
  const s = setup(env)
  const calls: { url: string; init: RequestInit; body: Record<string, unknown> }[] = []
  let reply: () => Response | Promise<Response> = () => new Response(OK, { status: 200 })
  const deps: Deps = {
    ...s.deps,
    fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) !== GROQ_ENDPOINT) return s.turso.fetch(input, init)
      calls.push({ url: String(input), init: init!, body: JSON.parse(String(init!.body)) as Record<string, unknown> })
      return reply()
    }) as typeof fetch,
  }
  return {
    ...s,
    deps,
    calls,
    reply(r: () => Response | Promise<Response>) {
      reply = r
    },
  }
}

const ask = (deps: Deps, token: string, body: unknown = { messages: [{ role: 'user', content: 'hi' }], max_completion_tokens: 100 }) =>
  handleAi(post('/api/ai', body, bearer(token)), deps)

describe('POST /api/ai', () => {
  it('forwards to Groq with the server key and returns its reply unchanged', async () => {
    const g = withGroq()
    const token = await signUp(g.deps, 'account a')
    const res = await ask(g.deps, token)
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('application/json')
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(await res.text()).toBe(OK)
    expect(g.calls).toHaveLength(1)
    expect(g.calls[0].init.method).toBe('POST')
    expect((g.calls[0].init.headers as Record<string, string>).Authorization).toBe('Bearer gsk_test')
  })

  it('passes Groq’s own 429 through, status and body', async () => {
    const g = withGroq()
    const token = await signUp(g.deps, 'account a')
    const limited = JSON.stringify({
      error: { message: 'Rate limit reached on tokens per minute (TPM): Limit 6000. Please try again in 6m19.5s.', type: 'tokens' },
    })
    g.reply(() => new Response(limited, { status: 429, headers: { 'content-type': 'application/json' } }))
    const res = await ask(g.deps, token)
    expect(res.status).toBe(429)
    expect(await res.text()).toBe(limited)
  })

  it('sets the model, never streams, caps the output and drops other fields', async () => {
    const g = withGroq()
    const token = await signUp(g.deps, 'account a')
    const sent = {
      model: 'llama-3.3-70b-versatile',
      messages: [{ role: 'user', content: 'hi' }],
      tools: [{ type: 'function', function: { name: 'f' } }],
      tool_choice: 'auto',
      temperature: 0.2,
      max_completion_tokens: 5000,
      response_format: { type: 'json_object' },
      stream: true,
      n: 3,
      user: 'someone',
      service_tier: 'flex',
    }
    expect((await ask(g.deps, token, sent)).status).toBe(200)
    expect(g.calls[0].body).toEqual({
      model: AI_MODEL,
      messages: sent.messages,
      tools: sent.tools,
      tool_choice: 'auto',
      temperature: 0.2,
      max_completion_tokens: 1000,
      response_format: { type: 'json_object' },
      stream: false,
    })
    await ask(g.deps, token, { messages: [], max_completion_tokens: 300 })
    expect(g.calls[1].body).toEqual({ model: AI_MODEL, messages: [], max_completion_tokens: 300, stream: false })
  })

  it.each([
    ['no messages', { max_completion_tokens: 10 }],
    ['no max_completion_tokens', { messages: [] }],
    ['max_completion_tokens 0', { messages: [], max_completion_tokens: 0 }],
    ['a fractional max_completion_tokens', { messages: [], max_completion_tokens: 1.5 }],
    ['tools that are not an array', { messages: [], max_completion_tokens: 10, tools: {} }],
    ['tool_choice "required"', { messages: [], max_completion_tokens: 10, tool_choice: 'required' }],
    ['a temperature that is not a number', { messages: [], max_completion_tokens: 10, temperature: 'hot' }],
    ['a response_format that is not an object', { messages: [], max_completion_tokens: 10, response_format: 'json' }],
  ])('answers 400 for %s, without calling Groq or counting', async (_, sent) => {
    const g = withGroq({ ...ENV, AI_DAILY_LIMIT: '1' })
    const token = await signUp(g.deps, 'account a')
    const res = await ask(g.deps, token, sent)
    expect(res.status).toBe(400)
    expect(((await res.json()) as ApiError).error.code).toBe('bad_request')
    expect(g.calls).toHaveLength(0)
    expect((await ask(g.deps, token)).status).toBe(200)
  })

  it('answers 401 without a known account, without calling Groq', async () => {
    const g = withGroq()
    expect((await handleAi(post('/api/ai', { messages: [], max_completion_tokens: 1 }), g.deps)).status).toBe(401)
    expect((await ask(g.deps, 'B'.repeat(43))).status).toBe(401)
    expect(g.calls).toHaveLength(0)
  })

  it('allows AI_DAILY_LIMIT calls per account per UTC day, then a 429 the app reads as daily', async () => {
    const g = withGroq({ ...ENV, AI_DAILY_LIMIT: '2' })
    const a = await signUp(g.deps, 'account a')
    const b = await signUp(g.deps, 'account b')
    expect((await ask(g.deps, a)).status).toBe(200)
    expect((await ask(g.deps, a)).status).toBe(200)
    const res = await ask(g.deps, a)
    expect(res.status).toBe(429)
    const { error } = (await res.json()) as ApiError
    expect(error).toEqual({
      code: 'rate_limited',
      message: 'Rate limit reached on requests per day (RPD) for this account: Limit 2. Please try again in 5h12m.',
    })
    // what src/ai/groq.ts reads from a 429
    const wait = /try again in ([\d.hms]+?)\.?(?:\s|$)/i.exec(error.message)?.[1]
    expect(wait).toBe('5h12m')
    expect(parseWait(wait!)).toBe((5 * 60 + 12) * 60_000)
    expect(/per day|\(RPD\)|\(TPD\)/i.test(error.message)).toBe(true)
    expect(g.calls).toHaveLength(2)

    // another account has its own count; the next UTC day starts again
    expect((await ask(g.deps, b)).status).toBe(200)
    g.setNow(Date.parse('2026-12-16T00:00:01Z'))
    expect((await ask(g.deps, a)).status).toBe(200)
  })

  it('counts 30 a day by default', async () => {
    const g = withGroq()
    const a = await signUp(g.deps, 'account a')
    for (let i = 0; i < 30; i++) expect((await ask(g.deps, a)).status).toBe(200)
    const res = await ask(g.deps, a)
    expect(res.status).toBe(429)
    expect(((await res.json()) as ApiError).error.message).toContain('Limit 30.')
  })

  it('answers 502 when Groq cannot be reached (the call still counts)', async () => {
    const g = withGroq({ ...ENV, AI_DAILY_LIMIT: '1' })
    const a = await signUp(g.deps, 'account a')
    g.reply(() => {
      throw new TypeError('fetch failed')
    })
    const res = await ask(g.deps, a)
    expect(res.status).toBe(502)
    expect(((await res.json()) as ApiError).error.code).toBe('server')
    g.reply(() => new Response(OK))
    expect((await ask(g.deps, a)).status).toBe(429)
  })

  it('answers 502 when Groq answers without JSON', async () => {
    const g = withGroq()
    const a = await signUp(g.deps, 'account a')
    g.reply(() => new Response('<html>Bad gateway</html>', { status: 503 }))
    const res = await ask(g.deps, a)
    expect(res.status).toBe(502)
    expect(((await res.json()) as ApiError).error.code).toBe('server')
  })

  it.each(['TURSO_URL', 'TURSO_TOKEN', 'GROQ_API_KEY'])('answers 503 without %s', async (name) => {
    const g = withGroq({ ...ENV, [name]: '  ' })
    const res = await ask(g.deps, 'A'.repeat(43))
    expect(res.status).toBe(503)
    expect(((await res.json()) as ApiError).error.code).toBe('not_configured')
  })
})

describe('the daily limit', () => {
  it('reads AI_DAILY_LIMIT, else 30', () => {
    expect(dailyLimit({})).toBe(30)
    expect(dailyLimit({ AI_DAILY_LIMIT: ' 50 ' })).toBe(50)
    expect(dailyLimit({ AI_DAILY_LIMIT: '0' })).toBe(0)
    expect(dailyLimit({ AI_DAILY_LIMIT: 'lots' })).toBe(30)
    expect(dailyLimit({ AI_DAILY_LIMIT: '-1' })).toBe(30)
  })

  it('writes the time to the next UTC midnight like Groq', () => {
    expect(untilUtcMidnight(Date.parse('2026-12-15T18:48:00Z'))).toBe('5h12m')
    expect(untilUtcMidnight(Date.parse('2026-12-15T23:59:30Z'))).toBe('1m')
    expect(untilUtcMidnight(Date.parse('2026-12-15T22:59:30Z'))).toBe('1h1m')
    expect(untilUtcMidnight(Date.parse('2026-12-15T00:00:00Z'))).toBe('24h0m')
  })
})
