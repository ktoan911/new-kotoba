// @vitest-environment node
import { describe, expect, it } from 'vitest'
import type { PushPrefs } from '../../src/account/pushProtocol.js'
import { GITHUB_JWKS, resetJwksCache } from './githubOidc.js'
import { decide, handlePush, localParts, studyDay, type PushRow } from './push.js'
import { bearer, ENV, post, setup, signUp } from './testing.js'
import { b64urlDecode, b64urlEncode } from './webpush.js'

const PREFS: PushPrefs = { tz: 'Asia/Tokyo', remind: '20:00', dayStartsAt: 4, daily: true, weekly: true }
/** Tokyo wall clock → ms. */
const tokyo = (iso: string) => Date.parse(`${iso}+09:00`)

describe('decide', () => {
  const row = (over: Partial<PushRow> = {}): PushRow => ({
    endpoint: 'https://push.example/1',
    prefs: PREFS,
    plan: { days: [{ day: '2026-12-24', reviews: 12, newWords: 5 }], roadmap: { day: '2026-12-24', text: 'đặt câu với 3 từ' } },
    ...over,
  })

  it('reads the local clock and the study day', () => {
    expect(localParts(tokyo('2026-12-27T18:30:00'), 'Asia/Tokyo')).toEqual({ day: '2026-12-27', hour: 18, minute: 30, weekday: 0 })
    expect(studyDay(tokyo('2026-12-25T02:00:00'), PREFS)).toBe('2026-12-24')
  })

  it('sends the reminder from the reminder time, once a study day', () => {
    expect(decide(row(), tokyo('2026-12-24T19:59:00')).daily).toBeUndefined()
    const d = decide(row(), tokyo('2026-12-24T20:10:00')).daily!
    expect(d.day).toBe('2026-12-24')
    expect(d.message.body).toBe('Hôm nay: ôn 12 thẻ, học 5 từ mới. Lộ trình: đặt câu với 3 từ.')
    expect(decide(row({ sentDay: '2026-12-24' }), tokyo('2026-12-24T21:00:00')).daily).toBeUndefined()
    // Not in the night.
    expect(decide(row(), tokyo('2026-12-24T23:30:00')).daily).toBeUndefined()
  })

  it('stays quiet when the day is done or there is nothing to do', () => {
    expect(decide(row({ plan: { days: [{ day: '2026-12-24', reviews: 3, newWords: 0 }], doneDay: '2026-12-24' } }), tokyo('2026-12-24T20:10:00')).daily).toBeUndefined()
    expect(decide(row({ plan: { days: [{ day: '2026-12-24', reviews: 0, newWords: 0 }] } }), tokyo('2026-12-24T20:10:00')).daily).toBeUndefined()
    expect(decide(row({ prefs: { ...PREFS, daily: false } }), tokyo('2026-12-24T20:10:00')).daily).toBeUndefined()
  })

  it('a plan from days ago: a plain reminder', () => {
    const d = decide(row(), tokyo('2026-12-26T20:10:00')).daily!
    expect(d.day).toBe('2026-12-26')
    expect(d.message.body).toBe('Mở Kotoba để xem hôm nay cần ôn gì.')
  })

  it('sends the weekly report on Sunday from 18:00, once a week, when the app sent this week', () => {
    const plan = { days: [], week: { week: '2026-12-21', text: '5 ngày học · 34 từ mới' } }
    expect(decide(row({ plan }), tokyo('2026-12-27T17:59:00')).weekly).toBeUndefined()
    expect(decide(row({ plan }), tokyo('2026-12-27T18:05:00')).weekly).toMatchObject({
      week: '2026-12-21',
      message: { body: '5 ngày học · 34 từ mới', url: '#/bao-cao-tuan' },
    })
    expect(decide(row({ plan, weekSent: '2026-12-21' }), tokyo('2026-12-27T19:00:00')).weekly).toBeUndefined()
    expect(decide(row({ plan: { days: [], week: { week: '2026-12-14', text: 'cũ' } } }), tokyo('2026-12-27T19:00:00')).weekly).toBeUndefined()
    expect(decide(row({ plan }), tokyo('2026-12-26T19:00:00')).weekly).toBeUndefined()
  })
})

async function vapidEnv() {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair
  const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey)
  const pub = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))
  return { VAPID_PUBLIC_KEY: b64urlEncode(pub), VAPID_PRIVATE_KEY: jwk.d!, VAPID_SUBJECT: 'mailto:test@example.com', CRON_SECRET: 'cron-secret-123' }
}

/** A browser's subscription keys (a real P-256 key and a 16-byte secret). */
async function browserKeys() {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair
  const p256dh = b64urlEncode(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)))
  return { p256dh, auth: b64urlEncode(crypto.getRandomValues(new Uint8Array(16))) }
}

describe('POST /api/push', () => {
  async function world() {
    const v = await vapidEnv()
    const s = setup({ ...ENV, ...v })
    const sent: { url: string; headers: Headers; body: Uint8Array }[] = []
    let status = 201
    const tursoFetch = s.deps.fetch
    s.deps.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.startsWith('https://push.example/')) {
        sent.push({ url, headers: new Headers(init?.headers), body: new Uint8Array(init?.body as ArrayBuffer) })
        return new Response(null, { status })
      }
      return tursoFetch(input, init)
    }) as typeof fetch
    const token = await signUp(s.deps, 'push-user')
    const call = (body: unknown, headers: Record<string, string> = bearer(token)) => handlePush(post('/api/push', body, headers), s.deps)
    return { ...s, v, sent, token, call, setStatus: (n: number) => (status = n) }
  }

  it("gives the public key: the host's when set, else one the server makes once and keeps", async () => {
    const w = await world()
    expect(await (await w.call({ op: 'key' }, {})).json()).toEqual({ publicKey: w.v.VAPID_PUBLIC_KEY })
    const s = setup()
    const first = (await (await handlePush(post('/api/push', { op: 'key' }), s.deps)).json()) as { publicKey: string }
    expect(b64urlDecode(first.publicKey)).toHaveLength(65)
    expect(await (await handlePush(post('/api/push', { op: 'key' }), s.deps)).json()).toEqual(first)
    expect((await handlePush(post('/api/push', { op: 'key' }), setup({ TURSO_URL: '' }).deps)).status).toBe(503)
  })

  it("the tick takes GitHub's OIDC token from this repository's push-tick workflow on main", async () => {
    resetJwksCache()
    const rsa = (await crypto.subtle.generateKey(
      { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
      true,
      ['sign', 'verify'],
    )) as CryptoKeyPair
    const jwk = { ...(await crypto.subtle.exportKey('jwk', rsa.publicKey)), kid: 'k1', use: 'sig' }
    const s = setup()
    const tursoFetch = s.deps.fetch
    s.deps.fetch = (async (input: RequestInfo | URL, init?: RequestInit) =>
      String(input) === GITHUB_JWKS ? Response.json({ keys: [jwk] }) : tursoFetch(input, init)) as typeof fetch
    const now = Date.parse('2026-12-24T11:00:00Z')
    s.setNow(now)
    const enc = (o: unknown) => b64urlEncode(new TextEncoder().encode(JSON.stringify(o)))
    const token = async (claims: Record<string, unknown>, kid = 'k1') => {
      const unsigned = `${enc({ alg: 'RS256', typ: 'JWT', kid })}.${enc({
        iss: 'https://token.actions.githubusercontent.com',
        aud: 'kotoba-push',
        exp: now / 1000 + 300,
        repository: 'ktoan911/new-kotoba',
        ref: 'refs/heads/main',
        workflow_ref: 'ktoan911/new-kotoba/.github/workflows/push-tick.yml@refs/heads/main',
        ...claims,
      })}`
      const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', rsa.privateKey, new TextEncoder().encode(unsigned)))
      return `${unsigned}.${b64urlEncode(sig)}`
    }
    const tick = async (t: string) => (await handlePush(post('/api/push', { op: 'tick' }, { authorization: `Bearer ${t}` }), s.deps)).status
    expect(await tick(await token({}))).toBe(200)
    expect(await tick(await token({ repository: 'someone/else' }))).toBe(401)
    expect(await tick(await token({ ref: 'refs/heads/feature' }))).toBe(401)
    expect(await tick(await token({ workflow_ref: 'ktoan911/new-kotoba/.github/workflows/ci.yml@refs/heads/main' }))).toBe(401)
    expect(await tick(await token({ aud: 'other' }))).toBe(401)
    expect(await tick(await token({ exp: now / 1000 - 120 }))).toBe(401)
    expect(await tick(await token({}, 'unknown'))).toBe(401)
    const good = await token({})
    expect(await tick(`${good.slice(0, -4)}AAAA`)).toBe(401)
    expect(await tick('')).toBe(401)
  })

  it('needs an account to subscribe', async () => {
    const w = await world()
    const res = await w.call({ op: 'subscribe' }, {})
    expect(res.status).toBe(401)
  })

  it('subscribes, updates the plan, and the tick sends once, encrypted and signed', async () => {
    const w = await world()
    const keys = await browserKeys()
    const subscription = { endpoint: 'https://push.example/abc', keys }
    expect((await w.call({ op: 'subscribe', subscription, prefs: PREFS })).status).toBe(200)
    const plan = { days: [{ day: '2026-12-24', reviews: 7, newWords: 0 }] }
    expect(await (await w.call({ op: 'update', endpoint: subscription.endpoint, prefs: PREFS, plan })).json()).toEqual({ ok: true, known: true })
    expect(await (await w.call({ op: 'update', endpoint: 'https://push.example/other', prefs: PREFS })).json()).toEqual({ ok: true, known: false })

    const tick = () => w.call({ op: 'tick' }, { authorization: `Bearer ${w.v.CRON_SECRET}` })
    expect((await w.call({ op: 'tick' }, { authorization: 'Bearer wrong' })).status).toBe(401)

    w.setNow(tokyo('2026-12-24T19:00:00'))
    expect(await (await tick()).json()).toEqual({ checked: 1, sent: 0, gone: 0, failed: 0 })
    w.setNow(tokyo('2026-12-24T20:05:00'))
    expect(await (await tick()).json()).toEqual({ checked: 1, sent: 1, gone: 0, failed: 0 })
    expect(w.sent).toHaveLength(1)
    const [msg] = w.sent
    expect(msg.headers.get('content-encoding')).toBe('aes128gcm')
    expect(msg.headers.get('authorization')).toMatch(new RegExp(`^vapid t=[\\w-]+\\.[\\w-]+\\.[\\w-]+, k=${w.v.VAPID_PUBLIC_KEY}$`))
    // salt ‖ rs ‖ idlen=65 ‖ the sender's key ‖ ciphertext
    expect(msg.body[20]).toBe(65)
    expect(msg.body.length).toBeGreaterThan(86 + 16)
    w.setNow(tokyo('2026-12-24T20:20:00'))
    expect(await (await tick()).json()).toMatchObject({ sent: 0 })
  })

  it('forgets a subscription the push service says is gone', async () => {
    const w = await world()
    const subscription = { endpoint: 'https://push.example/gone', keys: await browserKeys() }
    await w.call({ op: 'subscribe', subscription, prefs: PREFS, plan: { days: [{ day: '2026-12-24', reviews: 2, newWords: 1 }] } })
    w.setStatus(410)
    w.setNow(tokyo('2026-12-24T20:05:00'))
    const tick = () => w.call({ op: 'tick' }, { authorization: `Bearer ${w.v.CRON_SECRET}` })
    expect(await (await tick()).json()).toMatchObject({ gone: 1 })
    expect(await (await tick()).json()).toMatchObject({ checked: 0 })
  })

  it('rejects a subscription with bad keys', async () => {
    const w = await world()
    const res = await w.call({
      op: 'subscribe',
      subscription: { endpoint: 'https://push.example/x', keys: { p256dh: b64urlEncode(b64urlDecode('AAAA')), auth: 'abc' } },
      prefs: PREFS,
    })
    expect(res.status).toBe(400)
  })
})
