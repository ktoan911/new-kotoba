import { Link } from 'react-router-dom'
import type { DeckWithCounts } from '../../db/decks'
import { ancestorIds } from '../../lib/decks'
import Button, { LinkButton } from '../../ui/Button'
import DeckMenu, { type DeckAction } from './DeckMenu'

interface DeckTreeProps {
  decks: DeckWithCounts[]
  selectedId?: string
  onStudy: (deck: DeckWithCounts) => void
  onAction: (deck: DeckWithCounts, action: DeckAction) => void
}

const collator = new Intl.Collator('vi', { numeric: true, sensitivity: 'base' })
const numberFormat = new Intl.NumberFormat('vi-VN')

/** Decks with their subdecks nested; archived decks after the others, then by name. */
function childrenMap(decks: DeckWithCounts[]): Map<string | undefined, DeckWithCounts[]> {
  const ids = new Set(decks.map((x) => x.id))
  const map = new Map<string | undefined, DeckWithCounts[]>()
  for (const deck of decks) {
    // A parent that no longer exists makes the deck a root.
    const parent = deck.parentId !== undefined && ids.has(deck.parentId) ? deck.parentId : undefined
    const list = map.get(parent)
    if (list) list.push(deck)
    else map.set(parent, [deck])
  }
  for (const list of map.values()) {
    list.sort((a, b) => Number(a.archived) - Number(b.archived) || collator.compare(a.name, b.name))
  }
  return map
}

/** The deck column of Kho từ: tree, word and due counts, "Học" and the deck menu (TK §9). */
export default function DeckTree({ decks, selectedId, onStudy, onAction }: DeckTreeProps) {
  const children = childrenMap(decks)
  const byId = new Map(decks.map((x) => [x.id, x]))
  // A deck under an archived deck is archived too: "Học" would find nothing to study.
  const archived = (deck: DeckWithCounts) =>
    deck.archived || ancestorIds(decks, deck.id).some((a) => byId.get(a)?.archived)

  const renderList = (parent: string | undefined, nested: boolean) => (
    <ul className={nested ? 'deck-tree deck-tree-nested' : 'deck-tree'}>
      {(children.get(parent) ?? []).map((deck) => (
        <li key={deck.id}>
          <div className="deck-item" data-archived={archived(deck) || undefined}>
            <Link
              to={`/decks/${deck.id}`}
              className="deck-link"
              aria-current={deck.id === selectedId ? 'page' : undefined}
            >
              <span className="deck-name">
                {deck.color && <span className="deck-dot" style={{ background: deck.color }} aria-hidden="true" />}
                {deck.name}
              </span>{' '}
              <span className="deck-counts">
                {numberFormat.format(deck.noteCount)} từ · {numberFormat.format(deck.dueCount)} đến hạn
                {deck.archived && ' · Đã lưu trữ'}
              </span>
            </Link>
            {!archived(deck) && (
              <Button className="deck-study" onClick={() => onStudy(deck)} aria-label={`Học tập ${deck.path}`}>
                Học
              </Button>
            )}
            <LinkButton to={`/flashcards/${deck.id}`} className="deck-study" aria-label={`Lật thẻ ${deck.path}`}>
              Lật thẻ
            </LinkButton>
            <DeckMenu label={deck.path} archived={deck.archived} onAction={(a) => onAction(deck, a)} />
          </div>
          {children.has(deck.id) && renderList(deck.id, true)}
        </li>
      ))}
    </ul>
  )

  return (
    <nav className="deck-nav" aria-label="Các tập">
      {renderList(undefined, false)}
    </nav>
  )
}
