import { getDb } from '../../db/db'
import { setStarred } from '../../db/starred'
import { useLiveQuery } from '../../hooks/useLiveQuery'
import Icon from '../../ui/icons'
import { toast } from '../../ui/toast-store'

/**
 * ☆ on a card (Học, Lật thẻ, Sửa thẻ): stars the note or takes the star off. Reads the note itself, so it
 * shows the stored state wherever the card's data came from.
 */
export default function StarButton({ noteId, label = 'Gắn sao', className }: { noteId: string; label?: string; className?: string }) {
  const starred = useLiveQuery(() => getDb().notes.get(noteId).then((n) => n?.starredAt !== undefined), [noteId])
  const toggle = () => {
    setStarred(getDb(), noteId, !starred).catch(() => toast.show({ message: 'Không gắn sao được. Hãy thử lại.' }))
  }
  return (
    <button
      type="button"
      className={['icon-btn', 'star-btn', className].filter(Boolean).join(' ')}
      aria-label={label}
      aria-pressed={starred === true}
      title={starred ? 'Bỏ sao' : 'Gắn sao'}
      disabled={starred === undefined}
      onClick={toggle}
    >
      <Icon name="star" />
    </button>
  )
}
