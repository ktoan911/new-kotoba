import type { ApiError, ErrorCode } from '../../src/account/protocol.js'
import { SyncError } from '../../src/sync/turso.js'

/** What a handler needs from outside: the environment, and `fetch` for Turso and DeepInfra (tests pass fakes). */
export interface Deps {
  env: Record<string, string | undefined>
  fetch: typeof fetch
  /** the clock, in ms (tests set it) */
  now?: () => number
}

/** An answer to send as `{ error: { code, message } }`. */
export class HttpError extends Error {
  readonly status: number
  readonly code: ErrorCode

  constructor(status: number, code: ErrorCode, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

const HEADERS = { 'content-type': 'application/json', 'cache-control': 'no-store' }

export function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: HEADERS })
}

/** A JSON body sent as it is (DeepInfra's reply). */
export function rawJson(status: number, text: string): Response {
  return new Response(text, { status, headers: HEADERS })
}

export function fail(status: number, code: ErrorCode, message: string): Response {
  return json(status, { error: { code, message } } satisfies ApiError)
}

/** The body, at most `max` bytes, parsed as JSON. */
async function readJson(request: Request, max: number): Promise<unknown> {
  const tooLarge = () => new HttpError(413, 'too_large', `The request body is larger than ${max} bytes.`)
  const declared = Number(request.headers.get('content-length'))
  if (Number.isFinite(declared) && declared > max) throw tooLarge()
  const chunks: Uint8Array[] = []
  let size = 0
  if (request.body) {
    const reader = request.body.getReader()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > max) {
        await reader.cancel().catch(() => undefined)
        throw tooLarge()
      }
      chunks.push(value)
    }
  }
  const bytes = new Uint8Array(size)
  let at = 0
  for (const c of chunks) {
    bytes.set(c, at)
    at += c.byteLength
  }
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  } catch {
    throw new HttpError(400, 'bad_request', 'The request body is not valid JSON.')
  }
}

/**
 * One function: POST only, a JSON body of at most `maxBody` bytes, then `run`. A thrown `HttpError` becomes
 * its answer; a Turso failure is 502, anything else 500. Nothing from the request body is ever logged.
 */
export async function endpoint(
  request: Request,
  maxBody: number,
  run: (body: unknown) => Promise<Response>,
): Promise<Response> {
  try {
    if (request.method !== 'POST') throw new HttpError(405, 'bad_request', 'Only POST is allowed.')
    return await run(await readJson(request, maxBody))
  } catch (e) {
    if (e instanceof HttpError) {
      const res = fail(e.status, e.code, e.message)
      if (e.status === 405) res.headers.set('allow', 'POST')
      return res
    }
    if (e instanceof SyncError) {
      console.error('Turso failed:', e.message)
      return fail(502, 'server', 'The database failed. Please try again later.')
    }
    console.error('Unexpected error:', e instanceof Error ? e.message : 'unknown')
    return fail(500, 'server', 'The server failed. Please try again later.')
  }
}

export const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

export const badRequest = (message: string) => new HttpError(400, 'bad_request', message)
