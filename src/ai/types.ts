/**
 * The AI assistant's provider-agnostic core (spec 2026-12-14 §5.4). Screens never call a provider directly:
 * they build a task (system prompt, context JSON, output schema) and `runTask` sends it with the key this
 * device was given.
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
  apiKey: string
  model: string
  signal: AbortSignal
  fetchFn: typeof fetch
}

export interface AiProvider {
  id: string
  /** shown in Cài đặt */
  name: string
  generate(request: AiRequest, opts: GenerateOptions): Promise<AiResult>
}

/** What this device keeps in localStorage (`kotoba.ai`). */
export interface AiConfig {
  providerId: 'groq'
  modelId: string
  apiKey: string
}

export type AiErrorKind =
  | 'not_configured'
  | 'auth'
  | 'forbidden'
  | 'rate_limit'
  | 'server'
  | 'timeout'
  | 'network'
  | 'invalid_output'
  | 'too_long'
  | 'aborted'

export class AiError extends Error {
  readonly kind: AiErrorKind
  readonly retryAfterMs?: number

  constructor(kind: AiErrorKind, retryAfterMs?: number) {
    super(kind)
    this.name = 'AiError'
    this.kind = kind
    this.retryAfterMs = retryAfterMs
  }
}

/** Vietnamese copy for a failed request; never the raw error, which may echo the request. */
export function errorMessage(e: unknown): string {
  const kind = e instanceof AiError ? e.kind : 'network'
  switch (kind) {
    case 'not_configured':
      return 'Chưa thiết lập trợ lý AI. Dán khóa Groq ở Cài đặt.'
    case 'auth':
      return 'Khóa API không đúng hoặc đã bị thu hồi. Kiểm tra lại ở Cài đặt.'
    case 'forbidden':
      return 'Khóa này không được dùng model này.'
    case 'rate_limit': {
      const s = Math.max(1, Math.ceil(((e as AiError).retryAfterMs ?? 30_000) / 1000))
      return `Đang gửi quá nhanh. Thử lại sau ${s} giây.`
    }
    case 'server':
      return 'Groq đang lỗi. Thử lại sau ít phút.'
    case 'timeout':
      return 'Quá 30 giây chưa có trả lời. Thử lại.'
    case 'invalid_output':
      return 'Trợ lý trả lời sai dạng. Thử lại.'
    case 'too_long':
      return 'Câu quá dài. Rút ngắn hoặc bỏ bớt từ mục tiêu.'
    case 'aborted':
      return 'Đã dừng.'
    default:
      return 'Không kết nối được Groq. Kiểm tra mạng rồi thử lại.'
  }
}
