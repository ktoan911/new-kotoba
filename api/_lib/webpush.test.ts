// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { b64urlDecode, b64urlEncode, encryptPayload, vapidAuthorization } from './webpush.js'

describe('Web Push', () => {
  it('encrypts as the RFC 8291 test vector (Appendix A)', async () => {
    const body = await encryptPayload(
      { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' },
      b64urlDecode('V2hlbiBJIGdyb3cgdXAsIEkgd2FudCB0byBiZSBhIHdhdGVybWVsb24'),
      {
        senderPublic: b64urlDecode('BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8'),
        senderPrivate: b64urlDecode('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw'),
        salt: b64urlDecode('DGv6ra1nlYgDCS1FRnbzlw'),
      },
    )
    const header = 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8'
    const ciphertext = '8pfeW0KbunFT06SuDKoJH9Ql87S1QUrdirN6GcG7sFz1y1sqLgVi1VhjVkHsUoEsbI_0LpXMuGvnzQ'
    expect(b64urlEncode(body.slice(0, 86))).toBe(header)
    expect(b64urlEncode(body.slice(86))).toBe(ciphertext)
  })

  it('signs a VAPID token the public key verifies', async () => {
    const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair
    const d = (await crypto.subtle.exportKey('jwk', pair.privateKey)).d!
    const publicKey = b64urlEncode(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)))
    const auth = await vapidAuthorization('https://fcm.googleapis.com/fcm/send/abc', { publicKey, privateKey: d, subject: 'mailto:a@b.c' }, Date.parse('2026-12-24T00:00:00Z'))
    const [, jwt, k] = /^vapid t=([^,]+), k=(.+)$/.exec(auth)!
    expect(k).toBe(publicKey)
    const [h, c, s] = jwt.split('.')
    expect(JSON.parse(new TextDecoder().decode(b64urlDecode(c)))).toEqual({
      aud: 'https://fcm.googleapis.com',
      exp: Date.parse('2026-12-24T12:00:00Z') / 1000,
      sub: 'mailto:a@b.c',
    })
    const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pair.publicKey, b64urlDecode(s), new TextEncoder().encode(`${h}.${c}`))
    expect(ok).toBe(true)
  })
})
