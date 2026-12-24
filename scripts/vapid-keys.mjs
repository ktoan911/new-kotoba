// Makes the VAPID key pair for Thông báo đẩy (Web Push). Run once: node scripts/vapid-keys.mjs
// Put the three lines in Vercel → Settings → Environment Variables. Keep VAPID_PRIVATE_KEY secret.
const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
const b64url = (bytes) => Buffer.from(bytes).toString('base64url')
const publicKey = b64url(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)))
const { d } = await crypto.subtle.exportKey('jwk', pair.privateKey)
console.log(`VAPID_PUBLIC_KEY=${publicKey}`)
console.log(`VAPID_PRIVATE_KEY=${d}`)
console.log('CRON_SECRET=' + b64url(crypto.getRandomValues(new Uint8Array(32))))
