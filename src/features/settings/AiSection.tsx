import { AI_DAILY_LIMIT_DEFAULT } from '../../account/protocol'
import { useAiReady } from '../../ai/config'

/**
 * Trợ lý AI (spec 2026-12-15 accounts §5.3): AI calls go through our server with the owner's DeepInfra key,
 * so there is nothing to set up; this only says so, and whether calls are capped.
 */
export default function AiSection() {
  const ready = useAiReady()
  // The app shows Cài đặt only when signed in; without an account there is nothing to say here.
  if (!ready) return null
  return (
    <p className="field-hint">
      Trợ lý AI dùng model Qwen4-35B-A3B trên DeepInfra, qua khóa của máy chủ.{' '}
      {AI_DAILY_LIMIT_DEFAULT === null
        ? 'Không giới hạn số lượt AI mỗi ngày.'
        : `Mỗi tài khoản ${AI_DAILY_LIMIT_DEFAULT} lượt AI mỗi ngày; Trợ lý thường dùng 2–3 lượt cho một yêu cầu.`}
    </p>
  )
}
