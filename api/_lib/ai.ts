import { AI_DAILY_LIMIT_DEFAULT, AI_GLOBAL_DAILY_LIMIT_DEFAULT, AI_MODEL, BODY_MAX } from '../../src/account/protocol.js'
import { requireAccount } from './auth.js'
import { query } from './db.js'
import { capOf, need } from './env.js'
import { badRequest, endpoint, fail, HttpError, isObject, rawJson, type Deps } from './http.js'
import { countBack, countUnder, DAY_MS, untilUtcMidnight, utcDay } from './limits.js'

export { untilUtcMidnight } from './limits.js'

export const DEEPINFRA_ENDPOINT = 'https://api.deepinfra.com/v1/openai/chat/completions'
/** The most output tokens one call may ask for. */
export const MAX_COMPLETION_TOKENS = 1000

/** The `kotoba_ai_usage` account that counts every account's calls (an account key is never '*'). */
export const ALL_ACCOUNTS = '*'

/** AI_DAILY_LIMIT (per account) when it is a whole number ≥ 0, else no cap (null). */
export const dailyLimit = (env: Record<string, string | undefined>) => capOf(env, 'AI_DAILY_LIMIT', AI_DAILY_LIMIT_DEFAULT)

/** AI_GLOBAL_DAILY_LIMIT (all accounts together) when it is a whole number ≥ 0, else no cap (null). */
export const globalDailyLimit = (env: Record<string, string | undefined>) =>
  capOf(env, 'AI_GLOBAL_DAILY_LIMIT', AI_GLOBAL_DAILY_LIMIT_DEFAULT)

const usage = (key: string, day: string, limit: number) => countUnder('kotoba_ai_usage', 'account', 'day', key, day, limit)
const giveBack = (key: string, day: string) => countBack('kotoba_ai_usage', 'account', 'day', key, day)

const perDay = (whose: string, limit: number, now: number) =>
  new HttpError(
    429,
    'rate_limited',
    `Rate limit reached on requests per day (RPD) for ${whose}: Limit ${limit}. Please try again in ${untilUtcMidnight(now)}.`,
  )

/**
 * Takes one of today's calls for `account`, both from its own count (AI_DAILY_LIMIT) and the whole app's
 * (AI_GLOBAL_DAILY_LIMIT), or throws 429. Each count goes up in one statement only while under its limit,
 * so requests at once cannot both take the last call; when one count is full, the place taken in the other
 * is given back. A taken call stays taken, even when DeepInfra then fails. A count with no cap (the default)
 * is not kept at all.
 */
async function takeCall(db: Parameters<typeof query>[0], env: Deps['env'], account: string, now: number): Promise<void> {
  const limit = dailyLimit(env)
  const appLimit = globalDailyLimit(env)
  if (limit === null && appLimit === null) return
  const day = utcDay(now)
  const [mine, app] = await query(db, [
    usage(account, day, limit ?? Number.MAX_SAFE_INTEGER),
    usage(ALL_ACCOUNTS, day, appLimit ?? Number.MAX_SAFE_INTEGER),
    { sql: 'DELETE FROM kotoba_ai_usage WHERE day < ?', args: [utcDay(now - DAY_MS)] },
  ])
  if (mine.length > 0 && app.length > 0) return
  if (mine.length > 0) await query(db, [giveBack(account, day)])
  if (app.length > 0) await query(db, [giveBack(ALL_ACCOUNTS, day)])
  throw mine.length === 0 ? perDay('this account', limit ?? 0, now) : perDay('this app', appLimit ?? 0, now)
}

/**
 * Only the fields of `AiProxyRequest`; the server picks the model, never streams, caps the output (DeepInfra
 * reads it as `max_tokens`) and turns the model's thinking off (`reasoning_effort: 'none'`), so the whole
 * output budget goes to the answer.
 */
function deepInfraBody(body: unknown): Record<string, unknown> {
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
  out.max_tokens = Math.min(max_completion_tokens, MAX_COMPLETION_TOKENS)
  if (response_format !== undefined) out.response_format = response_format
  out.reasoning_effort = 'none'
  out.stream = false
  return out
}

/**
 * POST /api/ai: a DeepInfra chat completion with the app's key, for signed-in accounts only, at most
 * AI_DAILY_LIMIT per account and AI_GLOBAL_DAILY_LIMIT for all accounts per UTC day. DeepInfra's status and
 * JSON come back unchanged (spec 2026-12-15 §5.1), except a 401/402/403 from DeepInfra (the app's key is not
 * valid any more, or its account has no credit left), which is 503 `not_configured`: the account's own
 * sign-in is fine.
 */
export function handleAi(request: Request, deps: Deps): Promise<Response> {
  return endpoint(request, BODY_MAX.ai, async (body) => {
    const env = need(deps.env, 'TURSO_URL', 'TURSO_TOKEN', 'DEEPINFRA_API_KEY')
    const db = { url: env.TURSO_URL, token: env.TURSO_TOKEN, fetch: deps.fetch }
    const account = await requireAccount(db, request)
    const forward = deepInfraBody(body)

    await takeCall(db, deps.env, account, deps.now?.() ?? Date.now())

    let res: Response
    let text: string
    try {
      res = await deps.fetch(DEEPINFRA_ENDPOINT, {
        method: 'POST',
        headers: { Authorization: `Bearer ${env.DEEPINFRA_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(forward),
      })
      text = await res.text()
    } catch {
      return fail(502, 'server', 'Could not reach the AI service. Please try again.')
    }
    if (res.status === 401 || res.status === 403) {
      console.error('DeepInfra refused the server key:', res.status)
      return fail(503, 'not_configured', 'The AI key on the server is not valid.')
    }
    if (res.status === 402) {
      console.error('DeepInfra refused the call: the account has no credit left')
      return fail(503, 'not_configured', 'The AI account on the server has no credit left.')
    }
    try {
      JSON.parse(text)
    } catch {
      return fail(502, 'server', `The AI service answered ${res.status} without JSON. Please try again.`)
    }
    return rawJson(res.status, text)
  })
}
