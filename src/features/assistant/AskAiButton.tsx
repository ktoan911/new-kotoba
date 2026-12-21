import { Link } from 'react-router-dom'
import { useAiReady } from '../../ai/config'
import Icon from '../../ui/icons'

/**
 * "Hỏi AI về thẻ này": opens Trợ lý with this card attached, so "từ này" in the question means it.
 * Shown only when the assistant can be used (signed in).
 */
export default function AskAiButton({ noteId }: { noteId: string }) {
  const ready = useAiReady()
  if (!ready) return null
  return (
    <Link className="icon-btn" to={`/tro-ly?the=${encodeURIComponent(noteId)}`} aria-label="Hỏi AI về thẻ này" title="Hỏi AI về thẻ này">
      <Icon name="assistant" />
    </Link>
  )
}
