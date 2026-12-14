import { readAiConfig } from './config'
import type { TaskSpec } from './tasks'
import { AiError, type AiConfig, type AiProvider } from './types'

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

export async function runTask<T>(
  spec: TaskSpec<T>,
  opts: { signal?: AbortSignal; config?: AiConfig } = {},
): Promise<T> {
  const cfg = opts.config ?? readAiConfig()
  if (!cfg) throw new AiError('not_configured')
  if (utf8Bytes(JSON.stringify(spec.request)) > spec.maxBodyBytes) throw new AiError('too_long')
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
    const { data } = await provider.generate(spec.request, {
      apiKey: cfg.apiKey,
      model: cfg.modelId,
      signal: ctrl.signal,
      fetchFn,
    })
    if (opts.signal?.aborted) throw new AiError('aborted')
    return spec.validate(data)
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
