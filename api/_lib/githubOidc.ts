import { b64urlDecode } from './webpush.js'

/**
 * GitHub Actions' OIDC token (RS256 JWT): proof that a request comes from a workflow run of a given
 * repository, without a shared secret. The workflow asks GitHub for a token with our audience and sends
 * it as the bearer token; this checks its signature against GitHub's published keys and its claims.
 */

export const GITHUB_ISSUER = 'https://token.actions.githubusercontent.com'
export const GITHUB_JWKS = `${GITHUB_ISSUER}/.well-known/jwks`
export const PUSH_AUDIENCE = 'kotoba-push'

export interface OidcExpect {
  /** "owner/repo" */
  repository: string
  /** the workflow file allowed, e.g. ".github/workflows/push-tick.yml" */
  workflow: string
  /** the branch it must run on */
  ref: string
}

interface Jwk extends JsonWebKey {
  kid?: string
}

let cache: { at: number; keys: Jwk[] } | undefined
const CACHE_MS = 3_600_000

/** Forget the cached keys (tests). */
export function resetJwksCache(): void {
  cache = undefined
}

async function keysFor(fetchFn: typeof fetch, now: number, refresh: boolean): Promise<Jwk[]> {
  if (!refresh && cache && now - cache.at < CACHE_MS) return cache.keys
  const res = await fetchFn(GITHUB_JWKS, { headers: { Accept: 'application/json' } })
  if (!res.ok) throw new Error(`jwks ${res.status}`)
  const body = (await res.json()) as { keys?: Jwk[] }
  const keys = Array.isArray(body.keys) ? body.keys : []
  cache = { at: now, keys }
  return keys
}

const decodeJson = (part: string): Record<string, unknown> => JSON.parse(new TextDecoder().decode(b64urlDecode(part))) as Record<string, unknown>

/** Whether `token` is a valid GitHub Actions token for `expect`. Never throws. */
export async function verifyGithubToken(token: string, expect: OidcExpect, opts: { fetch: typeof fetch; now: number }): Promise<boolean> {
  try {
    const parts = token.split('.')
    if (parts.length !== 3) return false
    const header = decodeJson(parts[0])
    const claims = decodeJson(parts[1])
    if (header.alg !== 'RS256' || typeof header.kid !== 'string') return false

    let keys = await keysFor(opts.fetch, opts.now, false)
    let jwk = keys.find((k) => k.kid === header.kid)
    if (!jwk) {
      // GitHub rotated its keys since the cache was filled.
      keys = await keysFor(opts.fetch, opts.now, true)
      jwk = keys.find((k) => k.kid === header.kid)
    }
    if (!jwk || jwk.kty !== 'RSA') return false
    const key = await crypto.subtle.importKey('jwk', { kty: 'RSA', n: jwk.n, e: jwk.e }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify'])
    const signed = new TextEncoder().encode(`${parts[0]}.${parts[1]}`)
    if (!(await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlDecode(parts[2]), signed))) return false

    const seconds = opts.now / 1000
    const aud = claims.aud
    const audOk = aud === PUSH_AUDIENCE || (Array.isArray(aud) && aud.includes(PUSH_AUDIENCE))
    return (
      claims.iss === GITHUB_ISSUER &&
      audOk &&
      typeof claims.exp === 'number' &&
      claims.exp > seconds - 30 &&
      (typeof claims.nbf !== 'number' || claims.nbf < seconds + 30) &&
      typeof claims.repository === 'string' &&
      claims.repository.toLowerCase() === expect.repository.toLowerCase() &&
      claims.ref === expect.ref &&
      typeof claims.workflow_ref === 'string' &&
      claims.workflow_ref.toLowerCase().startsWith(`${expect.repository}/${expect.workflow}@`.toLowerCase())
    )
  } catch {
    return false
  }
}
