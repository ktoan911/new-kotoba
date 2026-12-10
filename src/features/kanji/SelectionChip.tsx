import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import Icon from '../../ui/icons'
import { useSelectionLookup, type SelectionLookup } from './useSelectionLookup'
import './kanji.css'

interface SelectionChipProps {
  /** The card element (Flashcard's `cardRef`): only a selection inside it counts. */
  cardRef: RefObject<HTMLElement | null>
  onOpen(text: string): void
}

/** Space kept between the chip and the selection, the card's edge or the viewport's edge (px). */
const GAP = 8

const coarsePointer = () => window.matchMedia?.('(pointer: coarse)').matches ?? false

/**
 * Where the chip goes. With a mouse it floats just above the selection (below it when there is no room),
 * kept inside the viewport. On a touch screen, or when the selection has no box, it docks at the bottom
 * edge of the card, where "Lật thẻ" is, so the system's own menu over the selection stays uncovered.
 */
function place(found: SelectionLookup, card: HTMLElement | null, chip: HTMLElement): { left: number; top: number } {
  const w = chip.offsetWidth
  const h = chip.offsetHeight
  const r = found.rect
  let left: number
  let top: number
  if (coarsePointer() || !r || (r.width === 0 && r.height === 0)) {
    const c = card?.getBoundingClientRect()
    left = c ? c.left + c.width / 2 - w / 2 : GAP
    top = c ? c.bottom - h - GAP : GAP
  } else {
    left = r.left + r.width / 2 - w / 2
    top = r.top - h - GAP
    if (top < GAP) top = r.bottom + GAP
  }
  return {
    left: Math.max(GAP, Math.min(left, window.innerWidth - w - GAP)),
    top: Math.max(GAP, Math.min(top, window.innerHeight - h - GAP)),
  }
}

/**
 * The "Tra Hán tự" chip shown while kanji on the card are selected. Pressing it keeps the selection (the
 * text is read at the press, before a touch browser may clear it) and opens the lookup for that text; it
 * lives outside the card, so it never flips or grades it.
 */
export default function SelectionChip({ cardRef, onOpen }: SelectionChipProps) {
  const found = useSelectionLookup(cardRef)
  // The selection at the press: the chip stays (and keeps its text) until the click, even if the
  // browser clears the selection in between.
  const [held, setHeld] = useState<SelectionLookup | null>(null)
  const shown = found ?? held
  const chipRef = useRef<HTMLButtonElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)

  useLayoutEffect(() => {
    // Measured before paint: the chip's size decides where it fits.
    if (shown && chipRef.current) setPos(place(shown, cardRef.current, chipRef.current))
  }, [shown, cardRef])

  // A press that ends without a click (dragged off the chip) lets the held text go. The click of a press
  // comes before this timer, in the same input event.
  useEffect(() => {
    if (!held) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const release = () => {
      timer = setTimeout(() => setHeld(null))
    }
    window.addEventListener('pointerup', release, true)
    window.addEventListener('pointercancel', release, true)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('pointerup', release, true)
      window.removeEventListener('pointercancel', release, true)
    }
  }, [held])

  if (!shown) return null

  const open = () => {
    const text = (held ?? found)?.text
    setHeld(null)
    // Let the selection go: the chip would otherwise come back over the card when the sheet closes.
    document.getSelection()?.removeAllRanges()
    if (text) onOpen(text)
  }

  return createPortal(
    <button
      ref={chipRef}
      type="button"
      className="kanji-chip"
      style={pos ? { left: pos.left, top: pos.top } : { visibility: 'hidden' }}
      // Pressing a button would clear the selection (and move focus) with a mouse.
      onMouseDown={(e) => e.preventDefault()}
      onPointerDown={() => setHeld((h) => found ?? h)}
      onClick={open}
    >
      <Icon name="kanji" />
      Tra Hán tự
    </button>,
    document.body,
  )
}
