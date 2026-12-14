import { AiError, type AiProvider, type AiRequest, type GenerateOptions } from './types'

/** Groq's OpenAI-style chat API. Its CORS allows any origin, so the browser calls it directly. */

export const GROQ_ORIGIN = 'https://api.groq.com'
const ENDPOINT = `${GROQ_ORIGIN}/openai/v1/chat/completions`

function retryAfterMs(res: Response): number | undefined {
  const s = Number(res.headers.get('retry-after'))
  return Number.isFinite(s) && s > 0 ? s * 1000 : undefined
}

async function errorOf(res: Response): Promise<AiError> {
  if (res.status === 401) return new AiError('auth')
  if (res.status === 403 || res.status === 404) return new AiError('forbidden')
  if (res.status === 429) return new AiError('rate_limit', retryAfterMs(res))
  if (res.status === 400) {
    // A reply that broke the schema comes back as 400 json_validate_failed.
    const body = (await res.json().catch(() => null)) as { error?: { code?: string } } | null
    if (body?.error?.code === 'json_validate_failed') return new AiError('invalid_output')
    return new AiError('server')
  }
  return new AiError('server')
}

export const groqProvider: AiProvider = {
  id: 'groq',
  name: 'Groq',
  async generate(req: AiRequest, { apiKey, model, signal, fetchFn }: GenerateOptions) {
    const res = await fetchFn(ENDPOINT, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: req.system },
          { role: 'user', content: req.user },
        ],
        temperature: 0.3,
        max_completion_tokens: req.maxOutputTokens,
        stream: false,
        response_format: {
          type: 'json_schema',
          json_schema: { name: req.schemaName, strict: true, schema: req.schema },
        },
      }),
      signal,
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
    })
    if (!res.ok) throw await errorOf(res)
    const body = (await res.json().catch(() => null)) as {
      choices?: { message?: { content?: unknown }; finish_reason?: string }[]
      usage?: { prompt_tokens?: number; completion_tokens?: number }
    } | null
    const choice = body?.choices?.[0]
    const content = choice?.message?.content
    if (typeof content !== 'string' || choice?.finish_reason === 'length') throw new AiError('invalid_output')
    let data: unknown
    try {
      data = JSON.parse(content)
    } catch {
      throw new AiError('invalid_output')
    }
    const u = body?.usage
    return {
      data,
      usage:
        u && typeof u.prompt_tokens === 'number' && typeof u.completion_tokens === 'number'
          ? { inputTokens: u.prompt_tokens, outputTokens: u.completion_tokens }
          : undefined,
    }
  },
}
