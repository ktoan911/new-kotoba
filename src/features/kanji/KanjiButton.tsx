import { kanjiIn } from '../../lib/kanji/dict'
import Icon from '../../ui/icons'

interface KanjiButtonProps {
  /** The text of the face on screen. */
  text: string
  onOpen(text: string): void
}

/** The 漢 corner button of a card: looks up every kanji of the face on screen; nothing when it has none. */
export default function KanjiButton({ text, onOpen }: KanjiButtonProps) {
  if (kanjiIn(text).length === 0) return null
  return (
    <button type="button" className="icon-btn" aria-label="Tra các chữ Hán trên thẻ" title="Tra các chữ Hán trên thẻ" onClick={() => onOpen(text)}>
      <Icon name="kanji" />
    </button>
  )
}
