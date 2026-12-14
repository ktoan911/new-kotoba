import type { TurnStatus } from '../../ai/roleplay'

type Status = Exclude<TurnStatus, 'none'>

/** Vietnamese verdicts of a checked sentence (Đặt câu and Nhập vai). */
export const STATUS_TEXT: Record<Status, string> = {
  dung: 'Câu đúng và tự nhiên',
  can_tu_nhien_hon: 'Cách nói tự nhiên hơn',
  can_sua: 'Nên sửa',
  chua_ro_y: 'Chưa rõ ý',
}

export const STATUS_TONE: Record<Status, string> = {
  dung: 'chip-success',
  can_tu_nhien_hon: 'chip-info',
  can_sua: 'chip-warning',
  chua_ro_y: 'chip-muted',
}

/** The word a chip shows for a card: its front's first line. */
export const chipWord = (front: string) => front.split('\n')[0]
