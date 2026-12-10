import { useEffect, useState, type RefObject } from 'react'
import { kanjiIn } from '../../lib/kanji/dict'

export interface SelectionLookup {
  /** The selected text; it holds at least one kanji. */
  text: string
  /** Where the selection is on screen (viewport coordinates), when the browser can tell. */
  rect?: DOMRect
}

/** Inside the card and not under an inert element (the hidden face, or the page behind a dialog). */
function usable(card: HTMLElement, node: Node | null): boolean {
  if (!node || !card.contains(node)) return false
  const el = node instanceof Element ? node : node.parentElement
  return !el?.closest('[inert]')
}

function read(card: HTMLElement | null): SelectionLookup | null {
  const sel = document.getSelection()
  if (!card || !sel || sel.isCollapsed || sel.rangeCount === 0) return null
  if (!usable(card, sel.anchorNode) || !usable(card, sel.focusNode)) return null
  const text = sel.toString()
  if (kanjiIn(text).length === 0) return null
  const range = sel.getRangeAt(0)
  const rect = typeof range.getBoundingClientRect === 'function' ? range.getBoundingClientRect() : undefined
  return { text, rect }
}

const sameRect = (a?: DOMRect, b?: DOMRect) =>
  a === b || (a !== undefined && b !== undefined && a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height)

/**
 * The text selected on the card, while there is one: non-null when the selection is not collapsed, both of
 * its ends lie inside `cardRef`'s element and it holds a kanji. Follows `selectionchange` (mouse drags,
 * long presses and their handles alike) and scrolling, so `rect` stays where the selection is.
 */
export function useSelectionLookup(cardRef: RefObject<HTMLElement | null>): SelectionLookup | null {
  const [found, setFound] = useState<SelectionLookup | null>(null)

  useEffect(() => {
    const update = () => {
      const next = read(cardRef.current)
      setFound((prev) => (prev && next && prev.text === next.text && sameRect(prev.rect, next.rect) ? prev : next))
    }
    document.addEventListener('selectionchange', update)
    // Capture: a face that scrolls inside the card moves the selection too.
    window.addEventListener('scroll', update, { capture: true, passive: true })
    window.addEventListener('resize', update)
    return () => {
      document.removeEventListener('selectionchange', update)
      window.removeEventListener('scroll', update, { capture: true })
      window.removeEventListener('resize', update)
    }
  }, [cardRef])

  return found
}
