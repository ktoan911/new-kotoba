import { readAiConfig } from './config'
import type { TaskSpec } from './tasks'
import { AiError, type AiConfig, type AiProvider, type ChatReply, type ChatRequest, type GenerateOptions } from './types'

/** Sends one task: one request at a time per caller, 30 s limit, Dừng, size budget, validated output. */

export const TIMEOUT_MS = 30_000

let fetchFn: typeof fetch = (...a) => fetch(...a)

/** Tests replace the network; `undefined` restores `fetch`. */
export function setAiFetch(fn?: typeof fetch): void {
  fetchFn = fn ?? ((...a) => fetch(...a))
}

async function providerFor(cfg: AiConfig): Promise<AiProvider> {
  // Loaded on the first request, so no AI code sits in the first download. Groq is the only provider.
  if (cfg.providerId !== 'groq') throw new AiError('not_configured')
  const { groqProvider } = await import('./groq')
  return groqProvider
}

const utf8Bytes = (s: string) => new TextEncoder().encode(s).length

/**
 * Calls the provider with the device's key, a 30 s limit and the caller's Dừng; any failure becomes an
 * `AiError`, and a reply arriving after Dừng is dropped.
 */
async function call<T>(
  maxBodyBytes: number,
  body: unknown,
  opts: { signal?: AbortSignal; config?: AiConfig },
  run: (provider: AiProvider, o: GenerateOptions) => Promise<T>,
): Promise<T> {
  const cfg = opts.config ?? readAiConfig()
  if (!cfg) throw new AiError('not_configured')
  if (utf8Bytes(JSON.stringify(body)) > maxBodyBytes) throw new AiError('too_long')
  if (opts.signal?.aborted) throw new AiError('aborted')

  const ctrl = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    ctrl.abort()
  }, TIMEOUT_MS)
  const onAbort = () => ctrl.abort()
  opts.signal?.addEventListener('abort', onAbort)
  try {
    const provider = await providerFor(cfg)
    const out = await run(provider, { apiKey: cfg.apiKey, model: cfg.modelId, signal: ctrl.signal, fetchFn })
    if (opts.signal?.aborted) throw new AiError('aborted')
    return out
  } catch (e) {
    if (opts.signal?.aborted) throw new AiError('aborted')
    if (timedOut) throw new AiError('timeout')
    if (e instanceof AiError) throw e
    throw new AiError('network')
  } finally {
    clearTimeout(timer)
    opts.signal?.removeEventListener('abort', onAbort)
  }
}

export async function runTask<T>(
  spec: TaskSpec<T>,
  opts: { signal?: AbortSignal; config?: AiConfig } = {},
): Promise<T> {
  const { data } = await call(spec.maxBodyBytes, spec.request, opts, (p, o) => p.generate(spec.request, o))
  return spec.validate(data)
}

/** Requests of the Trợ lý (system prompt, tools, trimmed history) stay under this. */
export const CHAT_MAX_BYTES = 48 * 1024

/** One step of the Trợ lý's tool-calling loop. */
export function runChat(req: ChatRequest, opts: { signal?: AbortSignal; config?: AiConfig } = {}): Promise<ChatReply> {
  return call(CHAT_MAX_BYTES, req, opts, (p, o) => p.chat(req, o))
}
