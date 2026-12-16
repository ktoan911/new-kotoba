// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { AI_MODEL, BODY_MAX, type ApiError } from '../../src/account/protocol.js'
import { parseWait } from '../../src/ai/deepinfra.js'
import { ALL_ACCOUNTS, dailyLimit, globalDailyLimit, DEEPINFRA_ENDPOINT, handleAi, untilUtcMidnight } from './ai.js'
import { accountKey } from './auth.js'
import type { Deps } from './http.js'
import { bearer, ENV, post, setup, signUp } from './testing.js'

const OK = JSON.stringify({ id: 'chatcmpl-1', choices: [{ index: 0, message: { role: 'assistant', content: 'xin chào' } }] })

/** The functions' deps with a fake DeepInfra in front of the fake Turso. */
function withAi(env: Record<string, string | undefined> = ENV) {
  const s = setup(env)
  const calls: { url: string; init: RequestInit; body: Record<string, unknown> }[] = []
  let reply: () => Response | Promise<Response> = () => new Response(OK, { status: 200 })
  const deps: Deps = {
    ...s.deps,
    fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) !== DEEPINFRA_ENDPOINT) return s.turso.fetch(input, init)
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

/** Today's counts in kotoba_ai_usage, by account key ('*' for the whole app). */
const usage = (g: ReturnType<typeof withAi>) =>
  Object.fromEntries(
    (g.turso.db.prepare('SELECT account, n FROM kotoba_ai_usage').all() as { account: string; n: number }[]).map((r) => [
      r.account,
      r.n,
    ]),
  )

const APP_LIMITED = 'Rate limit reached on requests per day (RPD) for this app: Limit 2. Please try again in 5h12m.'

describe('POST /api/ai', () => {
  it('forwards to DeepInfra with the server key and returns its reply unchanged', async () => {
    const g = withAi()
    const token = await signUp(g.deps, 'account a')
    const res = await ask(g.deps, token)
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('application/json')
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(await res.text()).toBe(OK)
    expect(g.calls).toHaveLength(1)
    expect(g.calls[0].init.method).toBe('POST')
    expect((g.calls[0].init.headers as Record<string, string>).Authorization).toBe('Bearer di_test')
  })

  it('passes DeepInfra’s own 429 through, status and body', async () => {
    const g = withAi()
    const token = await signUp(g.deps, 'account a')
    const limited = JSON.stringify({
      error: { message: 'Too many concurrent requests. Please try again in 6s.' },
    })
    g.reply(() => new Response(limited, { status: 429, headers: { 'content-type': 'application/json' } }))
    const res = await ask(g.deps, token)
    expect(res.status).toBe(429)
    expect(await res.text()).toBe(limited)
  })

  it('sets the model, never streams, caps the output as max_tokens, turns thinking off and drops other fields', async () => {
    const g = withAi()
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
      max_tokens: 1000,
      response_format: { type: 'json_object' },
      reasoning_effort: 'none',
      stream: false,
    })
    await ask(g.deps, token, { messages: [], max_completion_tokens: 300 })
    expect(g.calls[1].body).toEqual({ model: AI_MODEL, messages: [], max_tokens: 300, reasoning_effort: 'none', stream: false })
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
  ])('answers 400 for %s, without calling DeepInfra or counting', async (_, sent) => {
    const g = withAi({ ...ENV, AI_DAILY_LIMIT: '1' })
    const token = await signUp(g.deps, 'account a')
    const res = await ask(g.deps, token, sent)
    expect(res.status).toBe(400)
    expect(((await res.json()) as ApiError).error.code).toBe('bad_request')
    expect(g.calls).toHaveLength(0)
    expect((await ask(g.deps, token)).status).toBe(200)
  })

  it('forwards a message with three pictures as it is; a body over BODY_MAX.ai is 413 and not counted', async () => {
    const g = withAi()
    const token = await signUp(g.deps, 'account a')
    const picture = (c: string) => ({ type: 'image_url', image_url: { url: `data:image/jpeg;base64,${c.repeat(999_000)}` } })
    const messages = [{ role: 'user', content: [{ type: 'text', text: 'Đọc giúp mình' }, picture('a'), picture('b'), picture('c')] }]
    expect((await ask(g.deps, token, { messages, max_completion_tokens: 100 })).status).toBe(200)
    expect(g.calls[0].body.messages).toEqual(messages)

    const tooBig = [{ role: 'user', content: [picture('a'), picture('b'), picture('c'), picture('d'), picture('e')] }]
    const res = await ask(g.deps, token, { messages: tooBig, max_completion_tokens: 100 })
    expect(res.status).toBe(413)
    expect(((await res.json()) as ApiError).error.code).toBe('too_large')
    expect(g.calls).toHaveLength(1)
    expect(BODY_MAX.ai).toBeLessThan(4.5 * 1024 * 1024)
  })

  it('answers 401 without a known account, without calling DeepInfra', async () => {
    const g = withAi()
    expect((await handleAi(post('/api/ai', { messages: [], max_completion_tokens: 1 }), g.deps)).status).toBe(401)
    expect((await ask(g.deps, 'B'.repeat(43))).status).toBe(401)
    expect(g.calls).toHaveLength(0)
  })

  it('allows AI_DAILY_LIMIT calls per account per UTC day, then a 429 the app reads as daily', async () => {
    const g = withAi({ ...ENV, AI_DAILY_LIMIT: '2' })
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
    // what src/ai/deepinfra.ts reads from a 429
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
    const g = withAi()
    const a = await signUp(g.deps, 'account a')
    for (let i = 0; i < 30; i++) expect((await ask(g.deps, a)).status).toBe(200)
    const res = await ask(g.deps, a)
    expect(res.status).toBe(429)
    expect(((await res.json()) as ApiError).error.message).toContain('Limit 30.')
  })

  it('answers 502 when DeepInfra cannot be reached (the call still counts)', async () => {
    const g = withAi({ ...ENV, AI_DAILY_LIMIT: '1' })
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

  it('answers 502 when DeepInfra answers without JSON', async () => {
    const g = withAi()
    const a = await signUp(g.deps, 'account a')
    g.reply(() => new Response('<html>Bad gateway</html>', { status: 503 }))
    const res = await ask(g.deps, a)
    expect(res.status).toBe(502)
    expect(((await res.json()) as ApiError).error.code).toBe('server')
  })

  it('counts under the account key (SHA-256 of the token), never the token', async () => {
    const g = withAi()
    const a = await signUp(g.deps, 'account a')
    await ask(g.deps, a)
    expect(usage(g)).toEqual({ [await accountKey(a)]: 1, [ALL_ACCOUNTS]: 1 })
    expect(JSON.stringify(g.turso.db.prepare('SELECT * FROM kotoba_ai_usage').all())).not.toContain(a)
  })

  it('allows AI_GLOBAL_DAILY_LIMIT calls for all accounts together per UTC day, then a 429 the app reads as daily', async () => {
    const g = withAi({ ...ENV, AI_GLOBAL_DAILY_LIMIT: '2' })
    const [a, b, c] = [await signUp(g.deps, 'account a'), await signUp(g.deps, 'account b'), await signUp(g.deps, 'account c')]
    expect((await ask(g.deps, a)).status).toBe(200)
    expect((await ask(g.deps, b)).status).toBe(200)
    const res = await ask(g.deps, c)
    expect(res.status).toBe(429)
    const { error } = (await res.json()) as ApiError
    expect(error).toEqual({ code: 'rate_limited', message: APP_LIMITED })
    const wait = /try again in ([\d.hms]+?)\.?(?:\s|$)/i.exec(error.message)?.[1]
    expect(wait).toBe('5h12m')
    expect(parseWait(wait!)).toBe((5 * 60 + 12) * 60_000)
    expect(/per day|\(RPD\)|\(TPD\)/i.test(error.message)).toBe(true)
    expect(g.calls).toHaveLength(2)
    // c's own count was given back: it has made no call today
    expect(usage(g)[await accountKey(c)]).toBe(0)

    g.setNow(Date.parse('2026-12-16T00:00:01Z'))
    expect((await ask(g.deps, c)).status).toBe(200)
  })

  it('gives the app’s place back when the account is over its own limit', async () => {
    const g = withAi({ ...ENV, AI_DAILY_LIMIT: '1', AI_GLOBAL_DAILY_LIMIT: '2' })
    const [a, b, c] = [await signUp(g.deps, 'account a'), await signUp(g.deps, 'account b'), await signUp(g.deps, 'account c')]
    expect((await ask(g.deps, a)).status).toBe(200)
    for (let i = 0; i < 3; i++) {
      const res = await ask(g.deps, a)
      expect(res.status).toBe(429)
      expect(((await res.json()) as ApiError).error.message).toContain('for this account: Limit 1.')
    }
    expect((await ask(g.deps, b)).status).toBe(200)
    const res = await ask(g.deps, c)
    expect(res.status).toBe(429)
    expect(((await res.json()) as ApiError).error.message).toBe(APP_LIMITED)
    expect(usage(g)[ALL_ACCOUNTS]).toBe(2)
    expect(g.calls).toHaveLength(2)
  })

  it('lets no more calls through than the limits when requests come at once', async () => {
    const g = withAi({ ...ENV, AI_DAILY_LIMIT: '2', AI_GLOBAL_DAILY_LIMIT: '3' })
    const a = await signUp(g.deps, 'account a')
    const b = await signUp(g.deps, 'account b')
    const c = await signUp(g.deps, 'account c')
    const statuses = await Promise.all([a, a, a, a, b, b, b, c, c, c].map((t) => ask(g.deps, t).then((r) => r.status)))
    expect(statuses.filter((s) => s === 200)).toHaveLength(3)
    expect(statuses.filter((s) => s === 429)).toHaveLength(7)
    expect(g.calls).toHaveLength(3)
    const counts = usage(g)
    expect(counts[ALL_ACCOUNTS]).toBe(3)
    expect(counts[await accountKey(a)] + counts[await accountKey(b)] + counts[await accountKey(c)]).toBe(3)
    expect(counts[await accountKey(a)]).toBeLessThanOrEqual(2)
  })

  it('counts 90 a day for the whole app by default', async () => {
    const g = withAi({ ...ENV, AI_DAILY_LIMIT: '1000' })
    const a = await signUp(g.deps, 'account a')
    for (let i = 0; i < 90; i++) expect((await ask(g.deps, a)).status).toBe(200)
    const res = await ask(g.deps, a)
    expect(res.status).toBe(429)
    expect(((await res.json()) as ApiError).error.message).toContain('for this app: Limit 90.')
  })

  it.each([401, 403])('answers 503 not_configured when DeepInfra answers %i (the server’s key), and the call counts', async (status) => {
    const g = withAi({ ...ENV, AI_DAILY_LIMIT: '1' })
    const a = await signUp(g.deps, 'account a')
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    g.reply(() => new Response(JSON.stringify({ error: { message: 'Invalid API Key', code: 'invalid_api_key' } }), { status }))
    const res = await ask(g.deps, a)
    expect(res.status).toBe(503)
    expect((await res.json()) as ApiError).toEqual({
      error: { code: 'not_configured', message: 'The AI key on the server is not valid.' },
    })
    expect(JSON.stringify(err.mock.calls)).not.toContain('di_test')
    err.mockRestore()
    g.reply(() => new Response(OK))
    expect((await ask(g.deps, a)).status).toBe(429)
  })

  it('answers 503 not_configured when DeepInfra answers 402 (no credit left), and the call counts', async () => {
    const g = withAi({ ...ENV, AI_DAILY_LIMIT: '1' })
    const a = await signUp(g.deps, 'account a')
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    g.reply(() => new Response(JSON.stringify({ error: { message: 'Insufficient balance' } }), { status: 402 }))
    const res = await ask(g.deps, a)
    expect(res.status).toBe(503)
    expect((await res.json()) as ApiError).toEqual({
      error: { code: 'not_configured', message: 'The AI account on the server has no credit left.' },
    })
    err.mockRestore()
    g.reply(() => new Response(OK))
    expect((await ask(g.deps, a)).status).toBe(429)
  })

  it.each(['TURSO_URL', 'TURSO_TOKEN', 'DEEPINFRA_API_KEY'])('answers 503 without %s', async (name) => {
    const g = withAi({ ...ENV, [name]: '  ' })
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

  it('reads AI_GLOBAL_DAILY_LIMIT, else 90', () => {
    expect(globalDailyLimit({})).toBe(90)
    expect(globalDailyLimit({ AI_GLOBAL_DAILY_LIMIT: ' 95 ' })).toBe(95)
    expect(globalDailyLimit({ AI_GLOBAL_DAILY_LIMIT: '0' })).toBe(0)
    expect(globalDailyLimit({ AI_GLOBAL_DAILY_LIMIT: 'lots' })).toBe(90)
  })

  it('writes the time to the next UTC midnight for the client’s 429 reader', () => {
    expect(untilUtcMidnight(Date.parse('2026-12-15T18:48:00Z'))).toBe('5h12m')
    expect(untilUtcMidnight(Date.parse('2026-12-15T23:59:30Z'))).toBe('1m')
    expect(untilUtcMidnight(Date.parse('2026-12-15T22:59:30Z'))).toBe('1h1m')
    expect(untilUtcMidnight(Date.parse('2026-12-15T00:00:00Z'))).toBe('24h0m')
  })
})
