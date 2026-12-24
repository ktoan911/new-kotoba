/**
 * Web Push without a library: the message encryption of RFC 8291 (aes128gcm, RFC 8188) and the VAPID
 * signature of RFC 8292, with WebCrypto only (Node 20+ and the browser have it).
 */

export interface PushSubscriptionKeys {
  /** the browser's P-256 public key, uncompressed (65 bytes), base64url */
  p256dh: string
  /** the browser's 16-byte auth secret, base64url */
  auth: string
}

export interface VapidKeys {
  /** uncompressed P-256 public key (65 bytes), base64url: the app's applicationServerKey */
  publicKey: string
  /** the private scalar d (32 bytes), base64url */
  privateKey: string
  /** a contact for push services: "mailto:…" or "https://…" */
  subject: string
}

const subtle = globalThis.crypto.subtle

export function b64urlEncode(bytes: Uint8Array): string {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function b64urlDecode(text: string): Uint8Array<ArrayBuffer> {
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/')
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4))
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

function concat(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}

const utf8 = (s: string) => new TextEncoder().encode(s)

/** An uncompressed P-256 point (0x04 ‖ x ‖ y) as a JWK, with `d` for a private key. */
function pointJwk(point: Uint8Array, d?: Uint8Array): JsonWebKey {
  if (point.length !== 65 || point[0] !== 4) throw new Error('not an uncompressed P-256 public key')
  const jwk: JsonWebKey = { kty: 'EC', crv: 'P-256', x: b64urlEncode(point.slice(1, 33)), y: b64urlEncode(point.slice(33, 65)), ext: true }
  if (d) jwk.d = b64urlEncode(d)
  return jwk
}

async function hkdf(salt: Uint8Array<ArrayBuffer>, ikm: Uint8Array<ArrayBuffer>, info: Uint8Array<ArrayBuffer>, length: number): Promise<Uint8Array<ArrayBuffer>> {
  const key = await subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits'])
  return new Uint8Array(await subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8))
}

/** Fixed sender key and salt, for the RFC 8291 test vector only. */
export interface EncryptFixture {
  /** uncompressed public key (65 bytes) and private scalar (32 bytes) of the sender's ephemeral key */
  senderPublic: Uint8Array
  senderPrivate: Uint8Array
  salt: Uint8Array
}

/** Record size written in the header: the whole message fits in one record. */
const RECORD_SIZE = 4096

/**
 * The encrypted body of one push message (RFC 8291 §3.4): salt ‖ rs ‖ idlen ‖ keyid ‖ ciphertext, for
 * `Content-Encoding: aes128gcm`. `fixture` replaces the random ephemeral key and salt (tests).
 */
export async function encryptPayload(
  keys: PushSubscriptionKeys,
  plaintext: Uint8Array,
  fixture?: EncryptFixture,
): Promise<Uint8Array<ArrayBuffer>> {
  const uaPublic = b64urlDecode(keys.p256dh)
  const authSecret = b64urlDecode(keys.auth)
  if (authSecret.length !== 16) throw new Error('the auth secret is not 16 bytes')
  const uaKey = await subtle.importKey('jwk', pointJwk(uaPublic), { name: 'ECDH', namedCurve: 'P-256' }, false, [])

  let asPrivate: CryptoKey
  let asPublic: Uint8Array<ArrayBuffer>
  if (fixture) {
    asPrivate = await subtle.importKey('jwk', pointJwk(fixture.senderPublic, fixture.senderPrivate), { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits'])
    asPublic = new Uint8Array(fixture.senderPublic)
  } else {
    const pair = (await subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair
    asPrivate = pair.privateKey
    asPublic = new Uint8Array(await subtle.exportKey('raw', pair.publicKey))
  }
  const salt = fixture ? new Uint8Array(fixture.salt) : crypto.getRandomValues(new Uint8Array(16))

  const ecdhSecret = new Uint8Array(await subtle.deriveBits({ name: 'ECDH', public: uaKey }, asPrivate, 256))
  const ikm = await hkdf(authSecret, ecdhSecret, concat(utf8('WebPush: info\0'), uaPublic, asPublic), 32)
  const cek = await hkdf(salt, ikm, utf8('Content-Encoding: aes128gcm\0'), 16)
  const nonce = await hkdf(salt, ikm, utf8('Content-Encoding: nonce\0'), 12)

  // One record, so the delimiter is 0x02 (the last record), with no padding after it.
  const padded = concat(plaintext, new Uint8Array([2]))
  if (padded.length + 16 > RECORD_SIZE) throw new Error('the push message is too long')
  const aes = await subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt'])
  const ciphertext = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, padded))

  const header = new Uint8Array(21)
  header.set(salt, 0)
  new DataView(header.buffer).setUint32(16, RECORD_SIZE)
  header[20] = asPublic.length
  return concat(header, asPublic, ciphertext)
}

/** `Authorization: vapid t=<JWT>, k=<public key>` for a push service (RFC 8292), valid 12 hours. */
export async function vapidAuthorization(endpoint: string, vapid: VapidKeys, nowMs: number): Promise<string> {
  const header = b64urlEncode(utf8(JSON.stringify({ typ: 'JWT', alg: 'ES256' })))
  const claims = b64urlEncode(
    utf8(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(nowMs / 1000) + 12 * 3600, sub: vapid.subject })),
  )
  const unsigned = `${header}.${claims}`
  const key = await subtle.importKey(
    'jwk',
    pointJwk(b64urlDecode(vapid.publicKey), b64urlDecode(vapid.privateKey)),
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  )
  // WebCrypto's ECDSA signature is already r ‖ s, the form JWS wants.
  const sig = new Uint8Array(await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, utf8(unsigned)))
  return `vapid t=${unsigned}.${b64urlEncode(sig)}, k=${vapid.publicKey}`
}

export interface PushTarget extends PushSubscriptionKeys {
  endpoint: string
}

/** What a push service said: sent, gone (unsubscribed: forget the subscription), or failed (try later). */
export type PushOutcome = 'sent' | 'gone' | 'failed'

/** Sends one message (JSON, a few hundred bytes) to one subscription. */
export async function sendPush(
  target: PushTarget,
  message: unknown,
  vapid: VapidKeys,
  opts: { fetch: typeof fetch; now: number; ttlSeconds?: number },
): Promise<PushOutcome> {
  const body = await encryptPayload(target, utf8(JSON.stringify(message)))
  let res: Response
  try {
    res = await opts.fetch(target.endpoint, {
      method: 'POST',
      headers: {
        Authorization: await vapidAuthorization(target.endpoint, vapid, opts.now),
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        TTL: String(opts.ttlSeconds ?? 12 * 3600),
        Urgency: 'normal',
      },
      body,
    })
  } catch {
    return 'failed'
  }
  if (res.status === 404 || res.status === 410) return 'gone'
  return res.ok ? 'sent' : 'failed'
}
