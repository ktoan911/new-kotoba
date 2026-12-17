/**
 * The AI assistant's provider-agnostic core (spec 2026-12-14 §5.4). Screens never call a provider directly:
 * they build a task (system prompt, context JSON, output schema) and `runTask` sends it through our server
 * (`/api/ai`), which adds the model and the owner's DeepInfra key (spec 2026-12-15 accounts §5.3).
 */

export type JsonSchema = Record<string, unknown>

/** One request to a model: data travels as JSON in `user`, never spliced into `system`. */
export interface AiRequest {
  system: string
  /** the context, as a JSON string */
  user: string
  schemaName: string
  schema: JsonSchema
  maxOutputTokens: number
}

export interface AiUsage {
  inputTokens: number
  outputTokens: number
}

export interface AiResult {
  /** the parsed JSON the model returned, not validated yet */
  data: unknown
  usage?: AiUsage
}

export interface GenerateOptions {
  signal: AbortSignal
  fetchFn: typeof fetch
}

/** A piece of a learner message: text, or a picture as a `data:image/jpeg;base64,…` URL. */
export type ContentPart = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }

/** A chat message in the OpenAI shape DeepInfra takes (the Trợ lý's tool-calling loop). */
export type ChatMessage =
  | { role: 'system'; content: string }
  | { role: 'user'; content: string | ContentPart[] }
  | { role: 'assistant'; content: string | null; tool_calls?: ToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string }

export interface ToolCall {
  id: string
  type: 'function'
  function: { name: string; arguments: string }
}

export interface ToolSpec {
  type: 'function'
  function: { name: string; description: string; parameters: JsonSchema }
}

export interface ChatRequest {
  messages: ChatMessage[]
  tools: ToolSpec[]
  maxOutputTokens: number
}

export interface ChatReply {
  content: string | null
  toolCalls: ToolCall[]
}

export interface AiProvider {
  id: string
  /** shown in Cài đặt */
  name: string
  generate(request: AiRequest, opts: GenerateOptions): Promise<AiResult>
  /** One step of a tool-calling chat: the model answers in text or asks for tools. */
  chat(request: ChatRequest, opts: GenerateOptions): Promise<ChatReply>
}

/** The AI this device uses when signed in: the server picks the model, this only names it. */
export interface AiConfig {
  providerId: 'deepinfra'
  modelId: string
}

export type AiErrorKind =
  | 'not_configured'
  | 'server_key'
  | 'forbidden'
  | 'rate_limit'
  | 'server'
  | 'timeout'
  | 'network'
  | 'invalid_output'
  | 'too_long'
  | 'aborted'
  | 'unsupported'

export class AiError extends Error {
  readonly kind: AiErrorKind
  readonly retryAfterMs?: number
  /** a rate limit on requests or tokens per day: the day's quota is used up */
  readonly daily: boolean
  /** the limit is this account's AI calls for the day (our server), not the AI provider's */
  readonly account: boolean
  /** the limit is the whole app's AI calls for the day (our server) */
  readonly app: boolean

  constructor(kind: AiErrorKind, retryAfterMs?: number, daily = false, account = false, app = false) {
    super(kind)
    this.name = 'AiError'
    this.kind = kind
    this.retryAfterMs = retryAfterMs
    this.daily = daily
    this.account = account
    this.app = app
  }
}

/** "15 giây", "6 phút", "10 giờ 34 phút". */
function waitText(ms: number): string {
  const s = Math.max(1, Math.ceil(ms / 1000))
  if (s < 60) return `${s} giây`
  const m = Math.ceil(s / 60)
  if (m < 60) return `${m} phút`
  const h = Math.floor(m / 60)
  return m % 60 === 0 ? `${h} giờ` : `${h} giờ ${m % 60} phút`
}

/** Vietnamese copy for a failed request; never the raw error, which may echo the request. */
export function errorMessage(e: unknown): string {
  const kind = e instanceof AiError ? e.kind : 'network'
  switch (kind) {
    case 'not_configured':
      return 'Phiên đăng nhập đã hết. Hãy đăng nhập lại.'
    case 'server_key':
      return 'AI trên máy chủ chưa sẵn sàng (khóa DeepInfra chưa đặt, không hợp lệ hoặc hết tiền). Hãy báo chủ app.'
    case 'forbidden':
      return 'Khóa DeepInfra của máy chủ không được dùng model này. Hãy báo chủ app.'
    case 'rate_limit': {
      const { retryAfterMs, daily, account, app } = e as AiError
      if (app) {
        return retryAfterMs === undefined
          ? 'Hôm nay cả app đã dùng hết lượt AI chung. Thử lại vào ngày mai.'
          : `Hôm nay cả app đã dùng hết lượt AI chung. Thử lại sau ${waitText(retryAfterMs)}.`
      }
      if (account) {
        return retryAfterMs === undefined
          ? 'Đã hết lượt AI hôm nay của tài khoản này. Thử lại vào ngày mai.'
          : `Đã hết lượt AI hôm nay của tài khoản này. Thử lại sau ${waitText(retryAfterMs)}.`
      }
      if (daily) {
        return retryAfterMs === undefined
          ? 'Đã hết lượt dùng AI hôm nay. Thử lại vào ngày mai.'
          : `Đã hết lượt dùng AI hôm nay. Thử lại sau ${waitText(retryAfterMs)}.`
      }
      return `Đang gửi quá nhanh. Thử lại sau ${waitText(retryAfterMs ?? 30_000)}.`
    }
    case 'server':
      return 'Dịch vụ AI (DeepInfra) đang lỗi. Thử lại sau ít phút.'
    case 'timeout':
      return 'Quá 30 giây chưa có trả lời. Thử lại.'
    case 'invalid_output':
      return 'Trợ lý trả lời sai dạng. Thử lại.'
    case 'too_long':
      return 'Câu quá dài. Rút ngắn hoặc bỏ bớt từ mục tiêu.'
    case 'aborted':
      return 'Đã dừng.'
    case 'unsupported':
      return 'DeepInfra không nhận yêu cầu này (model có thể đã ngừng). Hãy cập nhật app.'
    default:
      return 'Không kết nối được dịch vụ AI. Kiểm tra mạng rồi thử lại.'
  }
}
