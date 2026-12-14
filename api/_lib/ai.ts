import { AI_DAILY_LIMIT_DEFAULT, AI_MODEL, BODY_MAX } from '../../src/account/protocol.js'
import { requireAccount } from './auth.js'
import { query } from './db.js'
import { need, optional } from './env.js'
import { badRequest, endpoint, fail, HttpError, isObject, rawJson, type Deps } from './http.js'

export const GROQ_ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions'
/** The most output tokens one call may ask for. */
export const MAX_COMPLETION_TOKENS = 1000

const DAY_MS = 24 * 60 * 60 * 1000

/** AI_DAILY_LIMIT when it is a whole number ≥ 0, else the default. */
export function dailyLimit(env: Record<string, string | undefined>): number {
  const raw = optional(env, 'AI_DAILY_LIMIT')?.trim()
  return raw && /^\d+$/.test(raw) ? Number(raw) : AI_DAILY_LIMIT_DEFAULT
}

/** Time until the next UTC midnight, as Groq writes it: "5h12m", "7m" (rounded up to the minute). */
export function untilUtcMidnight(now: number): string {
  const minutes = Math.max(1, Math.ceil((DAY_MS - (now % DAY_MS)) / 60_000))
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return h > 0 ? `${h}h${m}m` : `${m}m`
}

/** Only the fields of `AiProxyRequest`; the server picks the model, never streams, and caps the output. */
function groqBody(body: unknown): Record<string, unknown> {
  if (!isObject(body)) throw badRequest('Send a chat-completions body.')
  const { messages, tools, tool_choice, temperature, max_completion_tokens, response_format } = body
  if (!Array.isArray(messages)) throw badRequest('messages must be an array.')
  if (tools !== undefined && !Array.isArray(tools)) throw badRequest('tools must be an array.')
  if (tool_choice !== undefined && tool_choice !== 'auto' && tool_choice !== 'none') {
    throw badRequest('tool_choice must be "auto" or "none".')
  }
  if (temperature !== undefined && (typeof temperature !== 'number' || !Number.isFinite(temperature))) {
    throw badRequest('temperature must be a number.')
  }
  if (typeof max_completion_tokens !== 'number' || !Number.isInteger(max_completion_tokens) || max_completion_tokens < 1) {
    throw badRequest('max_completion_tokens must be a whole number ≥ 1.')
  }
  if (response_format !== undefined && !isObject(response_format)) throw badRequest('response_format must be an object.')
  const out: Record<string, unknown> = { model: AI_MODEL, messages }
  if (tools !== undefined) out.tools = tools
  if (tool_choice !== undefined) out.tool_choice = tool_choice
  if (temperature !== undefined) out.temperature = temperature
  out.max_completion_tokens = Math.min(max_completion_tokens, MAX_COMPLETION_TOKENS)
  if (response_format !== undefined) out.response_format = response_format
  out.stream = false
  return out
}

/**
 * POST /api/ai: a Groq chat completion with the app's key, for signed-in accounts only, at most
 * AI_DAILY_LIMIT per account per UTC day. Groq's status and JSON come back unchanged (spec 2026-12-15 §5.1).
 */
export function handleAi(request: Request, deps: Deps): Promise<Response> {
  return endpoint(request, BODY_MAX.ai, async (body) => {
    const env = need(deps.env, 'TURSO_URL', 'TURSO_TOKEN', 'GROQ_API_KEY')
    const db = { url: env.TURSO_URL, token: env.TURSO_TOKEN, fetch: deps.fetch }
    const account = await requireAccount(db, request)
    const forward = groqBody(body)

    const now = deps.now?.() ?? Date.now()
    const day = new Date(now).toISOString().slice(0, 10)
    const yesterday = new Date(now - DAY_MS).toISOString().slice(0, 10)
    const [[used]] = await query(db, [
      {
        sql:
          'INSERT INTO kotoba_ai_usage (account, day, n) VALUES (?, ?, 1) ' +
          'ON CONFLICT (account, day) DO UPDATE SET n = n + 1 RETURNING n',
        args: [account, day],
      },
      { sql: 'DELETE FROM kotoba_ai_usage WHERE day < ?', args: [yesterday] },
    ])
    const limit = dailyLimit(deps.env)
    if (Number(used?.[0] ?? 0) > limit) {
      throw new HttpError(
        429,
        'rate_limited',
        `Rate limit reached on requests per day (RPD) for this account: Limit ${limit}. ` +
          `Please try again in ${untilUtcMidnight(now)}.`,
      )
    }

    let res: Response
    let text: string
    try {
      res = await deps.fetch(GROQ_ENDPOINT, {
        method: 'POST',
        headers: { Authorization: `Bearer ${env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(forward),
      })
      text = await res.text()
    } catch {
      return fail(502, 'server', 'Could not reach the AI service. Please try again.')
    }
    try {
      JSON.parse(text)
    } catch {
      return fail(502, 'server', `The AI service answered ${res.status} without JSON. Please try again.`)
    }
    return rawJson(res.status, text)
  })
}
