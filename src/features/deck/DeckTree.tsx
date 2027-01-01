import type { CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import type { DeckWithCounts } from '../../db/decks'
import { ancestorIds } from '../../lib/decks'
import { normalizeVietnamese } from '../../lib/format'
import Button, { LinkButton } from '../../ui/Button'
import Icon from '../../ui/icons'
import DeckMenu, { type DeckAction } from './DeckMenu'

interface DeckTreeProps {
  decks: DeckWithCounts[]
  selectedId?: string
  /** Deck-name filter; when set, the matching decks are listed flat, by path. */
  query?: string
  onStudy: (deck: DeckWithCounts) => void
  onAction: (deck: DeckWithCounts, action: DeckAction) => void
  onCreate: () => void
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

/** First letter of the deck's name, for its coloured tile (decorative). */
const initial = (name: string) => [...name.trim()][0]?.toLocaleUpperCase('vi') ?? '?'

/**
 * The deck column of Kho từ (spec §5.6): one card per deck, subdecks nested under their parent, with the
 * deck's colour, its word, learnt and due counts, "Học", "Lật thẻ" and the deck menu; a "Tạo tập mới" tile last.
 */
export default function DeckTree({ decks, selectedId, query = '', onStudy, onAction, onCreate }: DeckTreeProps) {
  const children = childrenMap(decks)
  const byId = new Map(decks.map((x) => [x.id, x]))
  // A deck under an archived deck is archived too: "Học" would find nothing to study.
  const archived = (deck: DeckWithCounts) =>
    deck.archived || ancestorIds(decks, deck.id).some((a) => byId.get(a)?.archived)
  const folded = normalizeVietnamese(query.trim())

  const card = (deck: DeckWithCounts, title: string) => {
    const off = archived(deck)
    const style = deck.color ? ({ '--deck-color': deck.color } as CSSProperties) : undefined
    return (
      <div className="deck-card" data-archived={off || undefined} data-colored={deck.color ? true : undefined} style={style}>
        <div className="deck-card-top">
          <span className="deck-tile" aria-hidden="true">
            {initial(deck.name)}
          </span>
          <Link
            to={`/decks/${deck.id}`}
            className="deck-link"
            aria-current={deck.id === selectedId ? 'page' : undefined}
          >
            <span className="deck-name">{title}</span>{' '}
            <span className="deck-counts">
              <span className="chip">{numberFormat.format(deck.noteCount)} từ</span>
              <span className="visually-hidden"> · </span>
              <span className="chip">đã học {numberFormat.format(deck.learntCount)}</span>
              <span className="visually-hidden"> · </span>
              <span className={deck.dueCount > 0 ? 'chip chip-primary' : 'chip'}>
                {numberFormat.format(deck.dueCount)} đến hạn
              </span>
              {deck.archived && (
                <>
                  <span className="visually-hidden"> · </span>
                  <span className="chip chip-muted">Đã lưu trữ</span>
                </>
              )}
            </span>
            {deck.noteCount > 0 && (
              <span className="deck-learnt" aria-hidden="true">
                <span style={{ width: `${(deck.learntCount / deck.noteCount) * 100}%` }} />
              </span>
            )}
          </Link>
          <DeckMenu label={deck.path} archived={deck.archived} onAction={(a) => onAction(deck, a)} />
        </div>
        <div className="deck-card-actions">
          {!off && (
            <Button
              variant="primary"
              className="btn-sm"
              onClick={() => onStudy(deck)}
              aria-label={`Học tập ${deck.path}`}
            >
              <Icon name="study" />
              Học
            </Button>
          )}
          <LinkButton to={`/flashcards/${deck.id}`} className="btn-sm" aria-label={`Lật thẻ ${deck.path}`}>
            <Icon name="flip" />
            Lật thẻ
          </LinkButton>
        </div>
      </div>
    )
  }

  const renderList = (parent: string | undefined, nested: boolean) => (
    <ul className={nested ? 'deck-tree deck-tree-nested' : 'deck-tree'}>
      {(children.get(parent) ?? []).map((deck) => (
        <li key={deck.id}>
          {card(deck, deck.name)}
          {children.has(deck.id) && renderList(deck.id, true)}
        </li>
      ))}
    </ul>
  )

  const matches =
    folded === ''
      ? []
      : decks
          .filter((x) => normalizeVietnamese(x.path).includes(folded))
          .sort((a, b) => collator.compare(a.path, b.path))

  return (
    <nav className="deck-nav" aria-label="Các tập">
      {folded === '' ? (
        renderList(undefined, false)
      ) : matches.length === 0 ? (
        <p className="deck-none">Không có tập nào khớp với "{query.trim()}".</p>
      ) : (
        <ul className="deck-tree">
          {matches.map((deck) => (
            <li key={deck.id}>{card(deck, deck.path)}</li>
          ))}
        </ul>
      )}
      <button type="button" className="deck-new" onClick={onCreate}>
        <Icon name="plus" />
        Tạo tập mới
      </button>
    </nav>
  )
}
