import { useState, type ReactNode, type RefObject } from 'react'
import type { Card, Note } from '../../db/types'
import Button, { LinkButton } from '../../ui/Button'
import CharGrid from '../../ui/CharGrid'

interface CardBackProps {
  card: Card
  note: Note
  showHanviet: boolean
  /** Open the mnemonic from the start (the card was just forgotten). */
  forgotten: boolean
  /** Undefined when there is no Japanese voice: the button is hidden. */
  onSpeak?: () => void
  /** The note form's preview: no "Phát âm"/"Sửa" buttons. */
  preview?: boolean
  ref?: RefObject<HTMLDivElement | null>
}

const HAN = /\p{Script=Han}/u

/** Kanji of the word, each once, in order. */
function kanjiOf(word: string): string[] {
  return [...new Set(Array.from(word).filter((ch) => HAN.test(ch)))]
}

/** The sentence with every occurrence of the studied word in bold. */
function highlight(sentence: string, word: string): ReactNode[] {
  if (word === '') return [sentence]
  return sentence.split(word).flatMap((part, i) => (i === 0 ? [part] : [<b key={i}>{word}</b>, part]))
}

/** Back of the card: every field of the note (TK §9). Kanji chips are not clickable in phase 1. */
export default function CardBack({ card, note, showHanviet, forgotten, onSpeak, preview, ref }: CardBackProps) {
  const [mnemonicOpen, setMnemonicOpen] = useState(forgotten)
  const readingsBlock = card.kind === 'kanjiReadings'
  const kanji = readingsBlock ? [] : kanjiOf(note.word)

  return (
    <div className="card-back" ref={ref} tabIndex={-1}>
      {card.kind === 'recall' && <CharGrid text={note.word} size="md" />}

      <p className="card-reading">
        <span lang="ja">{readingsBlock ? (note.readingDotted ?? note.reading) : note.reading}</span>
        {note.pitch && note.pitch.length > 0 && <span className="card-pitch">cao độ {note.pitch.join(', ')}</span>}
      </p>
      {showHanviet && note.hanviet && <p className="card-hanviet">{note.hanviet}</p>}
      {card.kind !== 'recall' && !readingsBlock && <p className="card-meaning">{note.meaning}</p>}
      {note.pos && <p className="card-pos">{note.pos}</p>}
      {note.soundAlike && <p className="card-muted">Âm gần giống: {note.soundAlike}</p>}
      {note.image && <img className="card-image" src={note.image} alt={`Ảnh minh họa cho ${note.word}`} />}

      {note.examples.length > 0 && (
        <ul className="card-examples">
          {note.examples.map((ex, i) => (
            <li key={i}>
              <p lang="ja">{highlight(ex.jp, note.word)}</p>
              {ex.reading && (
                <p lang="ja" className="card-muted">
                  {ex.reading}
                </p>
              )}
              {ex.vi && <p>{ex.vi}</p>}
            </li>
          ))}
        </ul>
      )}

      {note.mnemonic && (
        <details
          className="card-mnemonic"
          open={mnemonicOpen}
          onToggle={(e) => setMnemonicOpen(e.currentTarget.open)}
        >
          <summary>Mẹo nhớ</summary>
          <p>{note.mnemonic}</p>
        </details>
      )}

      {kanji.length > 0 && (
        <ul className="kanji-chips" aria-label="Chữ Hán">
          {kanji.map((k) => (
            <li key={k} className="kanji-chip" lang="ja">
              {k}
            </li>
          ))}
        </ul>
      )}

      {!preview && (
        <div className="card-actions">
          {onSpeak && (
            <Button onClick={onSpeak} aria-keyshortcuts="P">
              Phát âm
            </Button>
          )}
          <LinkButton variant="ghost" to={`/notes/${note.id}`} aria-keyshortcuts="E">
            Sửa
          </LinkButton>
        </div>
      )}
    </div>
  )
}
