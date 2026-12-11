import type { Card, Note } from '../../db/types'
import { LEECH_LAPSES } from '../../lib/stats'

export type Face = 'front' | 'back'

/** Visible length, without spaces and line breaks (code points, so one kanji counts once). */
const lengthOf = (text: string) => [...text.replace(/\s/g, '')].length

/** The front is set large and shrinks as it gets longer (flashcard.css and study.css read `data-size`). */
function frontSize(text: string): 'xl' | 'lg' | 'md' | 'sm' {
  const n = lengthOf(text)
  if (n <= 4) return 'xl'
  if (n <= 10) return 'lg'
  if (n <= 24) return 'md'
  return 'sm'
}

const backSize = (text: string): 'lg' | 'md' => (lengthOf(text) <= 80 ? 'lg' : 'md')

/** A run of kana, kanji, CJK punctuation or full-width forms (the `JAPANESE` test of speech.ts, plus punctuation). */
const JAPANESE_RUN = /([\u3000-\u303f\u3040-\u30ff\u31f0-\u31ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff00-\uff60\uff66-\uff9f]+)/

/**
 * The back is mostly Vietnamese (Be Vietnam Pro) but often holds Japanese too: each Japanese run gets
 * `lang="ja"`, which base.css maps to the Japanese font stack and the right Han glyph shapes. The text
 * stays in one paragraph, so selection and the kanji chip are unaffected.
 */
function MixedText({ text }: { text: string }) {
  // split() with one capture group: odd entries are the Japanese runs.
  return (
    <>
      {text.split(JAPANESE_RUN).map((part, i) =>
        i % 2 === 1 ? (
          <span key={i} lang="ja">
            {part}
          </span>
        ) : (
          part
        ),
      )}
    </>
  )
}

/** The text of one face: the front is Japanese (`lang="ja"`); the back may hold an old note's image. */
export function FaceText({ note, face }: { note: Note; face: Face }) {
  if (face === 'front') {
    return (
      <p className="card-text card-text-front" lang="ja" data-size={frontSize(note.front)}>
        {note.front}
      </p>
    )
  }
  return (
    <>
      <p className="card-text card-text-back" data-size={backSize(note.back)}>
        <MixedText text={note.back} />
      </p>
      {note.image && <img className="card-image" src={note.image} alt="Ảnh minh họa của thẻ" draggable={false} />}
    </>
  )
}

/** Tags, "Thẻ mới" and "Hay quên" above the text of the face shown first. */
export function Labels({ card, note }: { card: Card; note: Note }) {
  const leech = card.fsrs.lapses >= LEECH_LAPSES
  if (note.tags.length === 0 && card.fsrs.state !== 0 && !leech) return null
  return (
    <div className="card-labels">
      {note.tags.map((t) => (
        <span key={t} className="card-label card-label-tag">
          {t}
        </span>
      ))}
      {card.fsrs.state === 0 && <span className="card-label card-label-new">Thẻ mới</span>}
      {leech && <span className="card-label card-label-leech">Hay quên</span>}
    </div>
  )
}
