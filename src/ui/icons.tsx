import type { ReactNode } from 'react'

/*
 * Inline SVG icons on a 24 px grid, drawn with 2 px round strokes in currentColor, so an icon takes the
 * colour of the text around it. Always decorative: the button or link carrying one names itself.
 */

export const ICON_NAMES = [
  'study',
  'decks',
  'stats',
  'settings',
  'flip',
  'speaker',
  'undo',
  'edit',
  'shuffle',
  'prev',
  'next',
  'close',
  'kanji',
  'plus',
  'more',
  'search',
  'upload',
  'download',
  'check',
  'alert',
  'info',
  'calendar',
  'bell',
  'palette',
  'storage',
  'trash',
  'file',
  'down',
  'sync',
  'star',
  'assistant',
  'chat',
  'image',
  'quiz',
] as const

export type IconName = (typeof ICON_NAMES)[number]

const SHAPES: Record<IconName, ReactNode> = {
  // A sheet with a ticked and an open answer.
  quiz: (
    <>
      <rect x="4" y="3" width="16" height="18" rx="2.5" />
      <path d="m7.5 8.5 1.3 1.3 2.4-2.6M14 8.5h2.5M14 15.5h2.5" />
      <circle cx="9.3" cy="15.5" r="1.6" />
    </>
  ),
  // An open book.
  study: (
    <>
      <path d="M12 6.5C9.5 4.8 6 4.4 3 5.2v13.3c3-.8 6.5-.4 9 1.3 2.5-1.7 6-2.1 9-1.3V5.2c-3-.8-6.5-.4-9 1.3Z" />
      <path d="M12 6.5v13.3" />
    </>
  ),
  // Two stacked cards.
  decks: (
    <>
      <rect x="3" y="7.5" width="14" height="13" rx="2.5" />
      <path d="M7 4.5h11a3 3 0 0 1 3 3V17" />
    </>
  ),
  stats: <path d="M4 20h16M7 16v-4M12 16V7M17 16v-7" />,
  // Two sliders.
  settings: (
    <>
      <path d="M4 7h8M18 7h2M4 17h2M12 17h8" />
      <circle cx="15" cy="7" r="2.5" />
      <circle cx="9" cy="17" r="2.5" />
    </>
  ),
  flip: (
    <>
      <path d="M4.5 10A8 8 0 0 1 18.4 7.2L20 9" />
      <path d="M20 4.5V9h-4.5" />
      <path d="M19.5 14A8 8 0 0 1 5.6 16.8L4 15" />
      <path d="M4 19.5V15h4.5" />
    </>
  ),
  speaker: (
    <>
      <path d="M11 5 6.5 9H3.5v6h3l4.5 4Z" />
      <path d="M15.5 9a4.5 4.5 0 0 1 0 6M18.5 6a8.5 8.5 0 0 1 0 12" />
    </>
  ),
  undo: (
    <>
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
    </>
  ),
  edit: (
    <>
      <path d="M4 20h4L19 9a2.83 2.83 0 0 0-4-4L4 16Z" />
      <path d="m13.5 6.5 4 4" />
    </>
  ),
  shuffle: (
    <>
      <path d="M16 3.5h4.5V8M4 20 20.5 3.5" />
      <path d="M20.5 16v4.5H16M14.5 14.5l6 6M4 4l5 5" />
    </>
  ),
  prev: <path d="m15 18-6-6 6-6" />,
  next: <path d="m9 18 6-6-6-6" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  // 漢 in a rounded square: "look up the kanji" (spec §7).
  kanji: (
    <>
      <rect x="2.5" y="2.5" width="19" height="19" rx="5" />
      <text className="icon-glyph" x="12" y="16.4" textAnchor="middle" lang="ja" fill="currentColor" stroke="none">
        漢
      </text>
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  // An arrow pointing down: "go to the end of the list".
  down: <path d="M12 5v14M6 13l6 6 6-6" />,
  // Three dots in a row: "more actions".
  more: (
    <>
      <circle cx="5.5" cy="12" r="1.25" fill="currentColor" />
      <circle cx="12" cy="12" r="1.25" fill="currentColor" />
      <circle cx="18.5" cy="12" r="1.25" fill="currentColor" />
    </>
  ),
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m15.5 15.5 5 5" />
    </>
  ),
  // An arrow into a tray: bring cards in.
  upload: (
    <>
      <path d="M12 15V3.5M7.5 8 12 3.5 16.5 8" />
      <path d="M4 14.5v3A2.5 2.5 0 0 0 6.5 20h11a2.5 2.5 0 0 0 2.5-2.5v-3" />
    </>
  ),
  download: (
    <>
      <path d="M12 3.5V15M7.5 10.5 12 15l4.5-4.5" />
      <path d="M4 14.5v3A2.5 2.5 0 0 0 6.5 20h11a2.5 2.5 0 0 0 2.5-2.5v-3" />
    </>
  ),
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  // A triangle with "!".
  alert: (
    <>
      <path d="M10.3 4.2 2.9 17.5A2 2 0 0 0 4.6 20.5h14.8a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0Z" />
      <path d="M12 9.5v4M12 17h.01" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5.5M12 7.5h.01" />
    </>
  ),
  calendar: (
    <>
      <rect x="3.5" y="5" width="17" height="15.5" rx="2.5" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
    </>
  ),
  bell: (
    <>
      <path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15Z" />
      <path d="M10 20.5a2.2 2.2 0 0 0 4 0" />
    </>
  ),
  // Half sun, half moon: light and dark themes.
  palette: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 3.5v17a8.5 8.5 0 0 0 0-17Z" fill="currentColor" />
    </>
  ),
  // A stack of discs: data kept on this device.
  storage: (
    <>
      <ellipse cx="12" cy="6" rx="7.5" ry="2.75" />
      <path d="M4.5 6v12c0 1.5 3.4 2.75 7.5 2.75s7.5-1.25 7.5-2.75V6" />
      <path d="M4.5 12c0 1.5 3.4 2.75 7.5 2.75s7.5-1.25 7.5-2.75" />
    </>
  ),
  trash: (
    <>
      <path d="M4 6.5h16M9.5 6.5V4.5h5v2" />
      <path d="M6 6.5 7 19a1.75 1.75 0 0 0 1.75 1.5h6.5A1.75 1.75 0 0 0 17 19l1-12.5" />
      <path d="M10 11v5.5M14 11v5.5" />
    </>
  ),
  // Two arrows chasing each other round a circle: data kept the same on every device.
  sync: (
    <>
      <path d="M20 11a8 8 0 0 0-14.3-4.3L4 8.5" />
      <path d="M4 4v4.5h4.5" />
      <path d="M4 13a8 8 0 0 0 14.3 4.3l1.7-1.8" />
      <path d="M20 20v-4.5h-4.5" />
    </>
  ),
  // A five-pointed star: a word to come back to (filled by CSS when on).
  star: <path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" />,
  // A four-pointed sparkle with a small one beside it: the AI assistant.
  assistant: (
    <>
      <path d="M11 3.5c.6 3.6 2.4 5.4 6 6-3.6.6-5.4 2.4-6 6-.6-3.6-2.4-5.4-6-6 3.6-.6 5.4-2.4 6-6z" />
      <path d="M18.5 15.5c.3 1.5 1 2.2 2.5 2.5-1.5.3-2.2 1-2.5 2.5-.3-1.5-1-2.2-2.5-2.5 1.5-.3 2.2-1 2.5-2.5z" />
    </>
  ),
  // A speech bubble: practising a conversation.
  chat: <path d="M5 5h14a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 19 17h-8l-4.5 3.5V17H5a1.5 1.5 0 0 1-1.5-1.5v-9A1.5 1.5 0 0 1 5 5z" />,
  file: (
    <>
      <path d="M14 3.5H7A2.5 2.5 0 0 0 4.5 6v12A2.5 2.5 0 0 0 7 20.5h10a2.5 2.5 0 0 0 2.5-2.5V9Z" />
      <path d="M14 3.5V9h5.5M8.5 13h7M8.5 16.5h5" />
    </>
  ),
  // A framed picture: a sun over hills.
  image: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
      <circle cx="9" cy="9.5" r="1.75" />
      <path d="m4 17.5 5-5 3.5 3.5 2.5-2.5 5 5" />
    </>
  ),
}

interface IconProps {
  name: IconName
  /** Width and height in CSS pixels (default 24). */
  size?: number
  className?: string
}

export default function Icon({ name, size = 24, className }: IconProps) {
  return (
    <svg
      className={className ? `icon ${className}` : 'icon'}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {SHAPES[name]}
    </svg>
  )
}
