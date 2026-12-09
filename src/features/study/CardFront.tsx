import { Link } from 'react-router-dom'
import type { Card, Note } from '../../db/types'
import CharGrid from '../../ui/CharGrid'

/** `fsrs.lapses` from which a card is a leech, "Hay quên" (TK §7.6). */
const LEECH_LAPSES = 6

interface CardFrontProps {
  card: Card
  note: Note
}

const PROMPT: Partial<Record<Card['kind'], string>> = {
  recognize: 'Từ này nghĩa là gì?',
  recall: 'Tiếng Nhật là gì?',
  kanjiReadings: 'Chữ này có những cách đọc nào?',
}

function Labels({ card, note }: CardFrontProps) {
  const leech = card.fsrs.lapses >= LEECH_LAPSES
  if (!note.jlpt && note.tags.length === 0 && card.fsrs.state !== 0 && !leech) return null
  return (
    <div className="card-labels">
      {note.jlpt && <span className="card-label">{note.jlpt}</span>}
      {note.tags.map((t) => (
        <span key={t} className="card-label card-label-tag">
          {t}
        </span>
      ))}
      {card.fsrs.state === 0 && <span className="card-label card-label-new">Từ mới</span>}
      {leech && (
        <>
          <span className="card-label card-label-leech">Hay quên</span>
          <Link className="card-label-link" to={`/notes/${note.id}?focus=mnemonic`}>
            Viết mẹo nhớ
          </Link>
        </>
      )}
    </div>
  )
}

/** Front of the card: Japanese word (recognize), meaning (recall) or a kanji (kanjiReadings). */
export default function CardFront({ card, note }: CardFrontProps) {
  return (
    <div className="card-front">
      <Labels card={card} note={note} />
      <p className="card-prompt">{PROMPT[card.kind] ?? PROMPT.recognize}</p>
      {card.kind === 'recall' ? (
        <p className="card-meaning-lg">{note.meaning}</p>
      ) : (
        <CharGrid text={note.word} size="lg" />
      )}
    </div>
  )
}
