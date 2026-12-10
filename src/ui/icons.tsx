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
] as const

export type IconName = (typeof ICON_NAMES)[number]

const SHAPES: Record<IconName, ReactNode> = {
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
