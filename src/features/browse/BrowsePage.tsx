import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { loadBrowseNotes } from '../../db/browse'
import { getDb } from '../../db/db'
import { useLiveQuery, useNow, useSettings } from '../../hooks/useLiveQuery'
import { ACTIVATES, shortcutsBlocked } from '../../lib/shortcuts'
import { shuffle } from '../../lib/shuffle'
import { starredOnlyDeckIds } from '../../lib/starred'
import { LinkButton } from '../../ui/Button'
import EmptyState from '../../ui/EmptyState'
import Flashcard from '../../ui/Flashcard'
import Icon from '../../ui/icons'
import KanjiButton from '../kanji/KanjiButton'
import KanjiSheet from '../kanji/KanjiSheet'
import SelectionChip from '../kanji/SelectionChip'
import { FaceText } from '../study/CardFront'
import StarButton from '../study/StarButton'
import AskAiButton from '../assistant/AskAiButton'
import '../study/study.css'
import './browse.css'

/**
 * "Lật thẻ tự do" (spec §5.3): the cards of a deck (or of the selected decks) one after another, as a
 * Quizlet set. Swipe left or → goes on, swipe right or ← goes back. It reads notes only: no grade, no
 * review log, no schedule change.
 */
export default function BrowsePage() {
  const { deckId } = useParams()
  // `?starred` (from "Từ gắn sao" in Kho từ) opens with only the starred cards.
  const [params] = useSearchParams()
  // Another deck starts again at the first card.
  return <Browse key={deckId} deckId={deckId} starredAtStart={params.has('starred')} />
}

function Browse({ deckId, starredAtStart }: { deckId: string | undefined; starredAtStart: boolean }) {
  const settings = useSettings()
  const now = useNow()
  const [starredOnly, setStarredOnly] = useState(starredAtStart)
  const notes = useLiveQuery(() => loadBrowseNotes(getDb(), deckId, { starred: starredOnly }), [deckId, starredOnly])
  const deck = useLiveQuery(
    async () => (deckId === undefined ? null : ((await getDb().decks.get(deckId)) ?? null)),
    [deckId],
  )
  const deckName = deck?.name
  // The deck itself is in "Chỉ học từ gắn sao": its cards are starred ones whatever the switch says.
  const deckStarredOnly = deck ? starredOnlyDeckIds([deck], now).has(deck.id) : false
  const [shuffled, setShuffled] = useState(false)
  // Changes with each press of "Trộn", so the order is new every time it is switched on.
  const [round, setRound] = useState(0)
  const [index, setIndex] = useState(0)
  const [turned, setTurned] = useState(false)
  const cardRef = useRef<HTMLElement>(null)
  // The text looked up in the kanji sheet; null while it is closed.
  const [lookup, setLookup] = useState<string | null>(null)

  // eslint-disable-next-line react-hooks/exhaustive-deps -- `round` only asks for a new random order
  const order = useMemo(() => (notes && shuffled ? shuffle(notes) : notes), [notes, shuffled, round])
  const total = order?.length ?? 0
  const at = Math.min(index, Math.max(0, total - 1))
  const note = order?.[at]

  const go = (to: number) => {
    if (to < 0 || to >= total) return
    setIndex(to)
    setTurned(false)
  }
  const next = () => go(at + 1)
  const prev = () => go(at - 1)
  const flip = () => setTurned((t) => !t)
  const toggleStarred = () => {
    setStarredOnly((s) => !s)
    setIndex(0)
    setTurned(false)
  }
  const toggleShuffle = () => {
    setShuffled((s) => !s)
    setRound((r) => r + 1)
    setIndex(0)
    setTurned(false)
  }

  const onKeyDown = useEffectEvent((e: KeyboardEvent) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.repeat || shortcutsBlocked(e.target) || !note) return
    if (e.key === ' ') {
      if (e.target instanceof Element && e.target.closest(ACTIVATES)) return
      e.preventDefault()
      flip()
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault()
      prev()
    } else if (e.key === 'ArrowRight') {
      e.preventDefault()
      next()
    }
  })

  useEffect(() => {
    const listener = (e: KeyboardEvent) => onKeyDown(e)
    document.addEventListener('keydown', listener)
    return () => document.removeEventListener('keydown', listener)
  }, [])

  const title = deckName ? `Lật thẻ: ${deckName}` : 'Lật thẻ tự do'
  let body
  if (!order || !settings) {
    body = (
      <p className="loading" role="status">
        Đang tải…
      </p>
    )
  } else if (!note && (starredOnly || deckStarredOnly)) {
    body = (
      <EmptyState
        title="Chưa có thẻ gắn sao"
        body={<p>Bấm ☆ ở góc thẻ khi học hoặc lật thẻ để gắn sao những từ chưa thuộc.</p>}
      />
    )
  } else if (!note) {
    body = (
      <EmptyState
        title="Chưa có thẻ để lật"
        body={<p>Tập này chưa có từ nào. Nhập thẻ để bắt đầu.</p>}
        actions={<LinkButton to="/import">Nhập thẻ</LinkButton>}
      />
    )
  } else {
    const tags = note.tags.length > 0 && (
      <div className="card-labels">
        {note.tags.map((t) => (
          <span key={t} className="card-label card-label-tag">
            {t}
          </span>
        ))}
      </div>
    )
    const { showBackFirst } = settings
    const backShown = turned !== showBackFirst
    body = (
      <>
        <div className="study-stage">
          <Flashcard
            key={`${round}:${note.id}`}
            front={
              <>
                {!showBackFirst && tags}
                <FaceText note={note} face="front" />
              </>
            }
            back={
              <>
                {showBackFirst && tags}
                <FaceText note={note} face="back" />
              </>
            }
            flipped={backShown}
            onFlip={flip}
            swipe={{ onLeft: next, onRight: prev, leftLabel: 'Tiếp', rightLabel: 'Trước' }}
            corner={
              <>
                <StarButton noteId={note.id} />
                <KanjiButton text={backShown ? note.back : note.front} onOpen={setLookup} />
                <AskAiButton noteId={note.id} />
              </>
            }
            cardRef={cardRef}
          />
        </div>
        <SelectionChip cardRef={cardRef} onOpen={setLookup} />
        <KanjiSheet text={lookup ?? ''} open={lookup !== null} onClose={() => setLookup(null)} />
        <div className="browse-nav">
          <button type="button" className="btn btn-secondary" onClick={prev} disabled={at === 0} aria-keyshortcuts="ArrowLeft">
            <Icon name="prev" />
            Trước
          </button>
          <button type="button" className="btn btn-secondary" onClick={next} disabled={at >= total - 1} aria-keyshortcuts="ArrowRight">
            Tiếp
            <Icon name="next" />
          </button>
        </div>
      </>
    )
  }

  return (
    <div className="page study-page browse-page">
      <header className="browse-head">
        <h1 className="study-title">{title}</h1>
        <div className="browse-tools">
          {note && (
            <p className="browse-count" aria-label={`Thẻ ${at + 1} trên ${total}`}>
              {at + 1} / {total}
            </p>
          )}
          <button
            type="button"
            className="icon-btn star-btn"
            onClick={toggleStarred}
            aria-pressed={starredOnly || deckStarredOnly}
            aria-label="Chỉ thẻ gắn sao"
            title={deckStarredOnly ? 'Tập này đang chỉ học từ gắn sao' : 'Chỉ thẻ gắn sao'}
            disabled={deckStarredOnly}
          >
            <Icon name="star" />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={toggleShuffle}
            aria-pressed={shuffled}
            aria-label="Trộn thẻ"
            title="Trộn thẻ"
            disabled={total < 2}
          >
            <Icon name="shuffle" />
          </button>
        </div>
      </header>
      {body}
    </div>
  )
}
