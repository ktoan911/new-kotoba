import { query, type Turso } from './db.js'
import { HttpError } from './http.js'

/** A password as the account knows it: NFC, without surrounding spaces. */
export const normalizePassword = (password: string) => password.normalize('NFC').trim()

function base64url(bytes: Uint8Array): string {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/**
 * The account of a password: base64url(HMAC-SHA256(ACCOUNT_SECRET, password)). It is also the bearer token;
 * the server never stores the password, and without the secret the id does not lead back to it.
 */
export async function accountId(secret: string, password: string): Promise<string> {
  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return base64url(new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(normalizePassword(password)))))
}

/** An HMAC-SHA256 in base64url: 43 characters. */
const TOKEN = /^Bearer\s+([A-Za-z0-9_-]{43})$/

/** The account of `Authorization: Bearer <token>`; 401 when there is none or it is unknown. */
export async function requireAccount(db: Turso, request: Request): Promise<string> {
  const token = TOKEN.exec(request.headers.get('authorization')?.trim() ?? '')?.[1]
  if (!token) throw new HttpError(401, 'unauthorized', 'Sign in first.')
  const [rows] = await query(db, [{ sql: 'SELECT 1 FROM kotoba_accounts WHERE id = ?', args: [token] }])
  if (rows.length === 0) throw new HttpError(401, 'unauthorized', 'This account does not exist. Sign in again.')
  return token
}
