import { authHeader } from '../account/account'
import { API, type AiProxyRequest } from '../account/protocol'
import { AiError, type AiProvider, type AiRequest, type ChatRequest, type GenerateOptions, type ToolCall } from './types'

/**
 * Groq's OpenAI-style chat API, reached through our server (`/api/ai`, spec 2026-12-15 accounts §5.3): the
 * browser sends the body without `model` and the account's token; the server adds the model and the owner's
 * key and answers with Groq's own status and JSON, so replies and errors read exactly as from Groq.
 */

function retryAfterMs(res: Response): number | undefined {
  const s = Number(res.headers.get('retry-after'))
  return Number.isFinite(s) && s > 0 ? s * 1000 : undefined
}

/** "6m19.5s", "10h33m36s", "15s" → ms. */
export function parseWait(text: string): number | undefined {
  const m = /^(?:(\d+)h)?(?:(\d+)m(?!s))?(?:(\d+(?:\.\d+)?)s)?(?:(\d+(?:\.\d+)?)ms)?$/.exec(text)
  if (!m || !text) return undefined
  const [, h, min, sec, ms] = m
  return ((Number(h ?? 0) * 60 + Number(min ?? 0)) * 60 + Number(sec ?? 0)) * 1000 + Number(ms ?? 0)
}

/**
 * A 429 body reads like Groq's: "… on requests per day (RPD): Limit 100, Used 100 … Please try again in
 * 10h33m36s. …". Our server's own daily limit per account says "… (RPD) for this account: Limit 30. …".
 */
async function rateLimitOf(res: Response): Promise<AiError> {
  const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null
  const message = body?.error?.message ?? ''
  const wait = /try again in ([\d.hms]+?)\.?(?:\s|$)/i.exec(message)?.[1]
  const daily = /per day|\(RPD\)|\(TPD\)/i.test(message)
  const account = /for this account/i.test(message)
  const app = /for this app/i.test(message)
  return new AiError('rate_limit', (wait && parseWait(wait)) || retryAfterMs(res), daily || account || app, account, app)
}

async function errorOf(res: Response): Promise<AiError> {
  // Our server refuses a missing or unknown token: the account has to sign in again.
  if (res.status === 401) return new AiError('not_configured')
  if (res.status === 403 || res.status === 404) return new AiError('forbidden')
  if (res.status === 429) return rateLimitOf(res)
  if (res.status === 400) {
    // A reply that broke the schema comes back as 400 json_validate_failed.
    const body = (await res.json().catch(() => null)) as { error?: { code?: string } } | null
    if (body?.error?.code === 'json_validate_failed') return new AiError('invalid_output')
    return new AiError('unsupported')
  }
  if (res.status === 413) return new AiError('too_long')
  // 503: our server has no valid Groq key (unset, revoked); signing in again would not help.
  if (res.status === 503) return new AiError('server_key')
  return new AiError('server')
}

async function post(body: AiProxyRequest, { signal, fetchFn }: GenerateOptions): Promise<Response> {
  let auth: { Authorization: string }
  try {
    auth = authHeader()
  } catch {
    throw new AiError('not_configured')
  }
  const res = await fetchFn(API.ai, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...auth },
    body: JSON.stringify(body),
    signal,
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
  })
  if (!res.ok) throw await errorOf(res)
  return res
}

const isToolCall = (c: unknown): c is ToolCall => {
  const f = (c as ToolCall | null)?.function
  return typeof (c as ToolCall | null)?.id === 'string' && typeof f?.name === 'string' && typeof f.arguments === 'string'
}

export const groqProvider: AiProvider = {
  id: 'groq',
  name: 'Groq',
  async chat(req: ChatRequest, opts: GenerateOptions) {
    const res = await post(
      {
        messages: req.messages,
        tools: req.tools,
        tool_choice: 'auto',
        temperature: 0.2,
        max_completion_tokens: req.maxOutputTokens,
        stream: false,
      },
      opts,
    )
    const body = (await res.json().catch(() => null)) as {
      choices?: { message?: { content?: unknown; tool_calls?: unknown }; finish_reason?: string }[]
    } | null
    const choice = body?.choices?.[0]
    const message = choice?.message
    if (!message || choice?.finish_reason === 'length') throw new AiError('invalid_output')
    const calls = Array.isArray(message.tool_calls) ? message.tool_calls : []
    if (!calls.every(isToolCall)) throw new AiError('invalid_output')
    // A reasoning model may put its thinking in <think>…</think>; only the answer is shown.
    const text = typeof message.content === 'string' ? message.content.replace(/<think>[\s\S]*?(<\/think>|$)/g, '').trim() : ''
    const content = text || null
    if (!content && calls.length === 0) throw new AiError('invalid_output')
    return { content, toolCalls: calls.map((c) => ({ id: c.id, type: 'function' as const, function: { name: c.function.name, arguments: c.function.arguments } })) }
  },
  async generate(req: AiRequest, opts: GenerateOptions) {
    const res = await post(
      {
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
      },
      opts,
    )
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
