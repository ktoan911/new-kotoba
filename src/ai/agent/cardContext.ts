import { clip } from '../tasks'

/** The card the learner was looking at when they pressed "Hỏi AI" (Học, Kho từ). */
export interface CardContext {
  noteId: string
  /** the word as a chip shows it: the front's first line */
  word: string
  /** the deck's path, "N3 › Bài 5" */
  deck: string
  front: string
  back: string
}

const FACE_MAX = 800

/**
 * The note put before the learner's first message about that card. It goes to the model only; the chat
 * shows "Về thẻ: …" instead. With the id the model can also change the card with its tools.
 */
export function cardContextText(c: CardContext): string {
  return [
    '[Thẻ người dùng đang xem khi bấm "Hỏi AI". "Từ này", "thẻ này" trong câu hỏi là thẻ này.]',
    `id: ${c.noteId}`,
    `tập: ${c.deck}`,
    `mặt trước: ${clip(c.front, FACE_MAX).text}`,
    `mặt sau: ${clip(c.back, FACE_MAX).text}`,
    '[Hết thông tin thẻ. Câu hỏi của người dùng:]',
  ].join('\n')
}
