import {
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  type Ref,
} from 'react'
import Icon from './icons'
import './flashcard.css'

export interface FlashcardSwipe {
  /** Called once the card has flown out to the left ("Chưa thuộc" on the study screen). */
  onLeft(): void
  onRight(): void
  leftLabel: string
  rightLabel: string
}

export interface FlashcardProps {
  front: ReactNode
  back: ReactNode
  /** The back is shown. Flipping is the parent's state: `onFlip` asks for the other face. */
  flipped: boolean
  onFlip(): void
  /** Horizontal drag to grade; without it the card only flips. */
  swipe?: FlashcardSwipe
  /** Top-right slot over both faces (speaker, 漢). Clicks on its controls never flip the card. */
  corner?: ReactNode
  /** The card element (the `role="group"`), e.g. to check where a text selection is. */
  cardRef?: Ref<HTMLElement>
  /** Focus the "Lật thẻ" button when the card mounts (after a grade, so Space goes on flipping). */
  autoFocus?: boolean
}

/** Below this distance a press is a tap (flip); beyond it, a drag (spec §5.2). */
const TAP_SLOP = 8
/** A release past this share of the card's width grades… */
const FLING_FRACTION = 0.35
/** …and so does a quick flick: faster than this (px/ms) over more than FLING_MIN_DX. */
const FLING_VELOCITY = 0.5
const FLING_MIN_DX = 60
/** How long the card takes to fly out before the grade; matches `.fc.is-flung` in flashcard.css. */
export const FLING_MS = 220
/** The spring back of `.fc.is-returning` (flashcard.css), after which the card is at rest again. */
const RETURN_MS = 360
/** Velocity is measured over the last part of the drag only. */
const VELOCITY_WINDOW_MS = 100

/** Presses on these keep their own meaning: they never flip or drag the card. */
const INTERACTIVE = 'a[href], button, input, textarea, select, summary, label, [role="button"], [contenteditable="true"]'

type Mode = 'pending' | 'swipe' | 'ignore'

interface Drag {
  pointerId: number
  x0: number
  y0: number
  width: number
  mode: Mode
  samples: { x: number; t: number }[]
}

/** Text is selected inside `root`: a tap there is the end of a selection, not a flip or a swipe. */
function selectionInside(root: HTMLElement): boolean {
  const sel = window.getSelection?.()
  if (!sel || sel.isCollapsed || sel.rangeCount === 0 || sel.toString() === '') return false
  return (sel.anchorNode !== null && root.contains(sel.anchorNode)) || (sel.focusNode !== null && root.contains(sel.focusNode))
}

/** The point is over a glyph of the element's own text, where a mouse drag selects text instead. */
function overText(target: Element, x: number, y: number): boolean {
  if (typeof document.createRange !== 'function') return false
  for (const node of target.childNodes) {
    if (node.nodeType !== Node.TEXT_NODE || !node.textContent?.trim()) continue
    const range = document.createRange()
    range.selectNodeContents(node)
    const rects = typeof range.getClientRects === 'function' ? range.getClientRects() : []
    for (const r of rects) if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return true
  }
  return false
}

/** The words of a face, one space between separate pieces of text (a label chip and the word next to it). */
function spokenText(face: HTMLElement | null): string {
  if (!face) return ''
  const parts: string[] = []
  const walker = document.createTreeWalker(face, NodeFilter.SHOW_TEXT)
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const t = n.textContent?.trim()
    if (t) parts.push(t)
  }
  return parts.join(' ')
}

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

/**
 * A two-faced card, as on Quizlet: tap (or "Lật thẻ") flips it both ways as often as wanted, with a 3D turn
 * (a crossfade under reduced motion). With `swipe`, a horizontal drag moves and tilts it and fades in the
 * label of that side; released far or fast enough it flies out and calls `onLeft`/`onRight`, otherwise it
 * springs back. Vertical drags (scrolling), drags over text with a mouse (selecting) and taps that end a
 * selection do neither: whether text was selected is read at the press, since the browser clears the
 * selection before the click. The second click of a double-click does not flip again.
 */
export default function Flashcard({ front, back, flipped, onFlip, swipe, corner, cardRef, autoFocus }: FlashcardProps) {
  const rootRef = useRef<HTMLElement | null>(null)
  const frontRef = useRef<HTMLDivElement>(null)
  const backRef = useRef<HTMLDivElement>(null)
  const liveRef = useRef<HTMLParagraphElement>(null)
  const flipButtonRef = useRef<HTMLButtonElement>(null)
  const drag = useRef<Drag | null>(null)
  // The last press moved beyond the tap slop: the click that follows it is not a flip.
  const moved = useRef(false)
  // Text in the card was selected when the last press began: its click only ends the selection.
  const selectedAtPress = useRef(false)
  const flingTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const restTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const [dx, setDx] = useState(0)
  const [phase, setPhase] = useState<'rest' | 'dragging' | 'returning' | 'flung'>('rest')

  // The parent's ref gets the card element (Task 8 checks that a selection lies inside it).
  useImperativeHandle(cardRef, () => rootRef.current as HTMLElement, [])

  useEffect(() => {
    if (autoFocus) flipButtonRef.current?.focus()
  }, [autoFocus])

  // Read the shown face out after each flip (and when the card appears).
  useEffect(() => {
    const face = flipped ? backRef.current : frontRef.current
    if (liveRef.current) liveRef.current.textContent = `${flipped ? 'Mặt sau' : 'Mặt trước'}: ${spokenText(face)}`
  }, [flipped])

  useEffect(
    () => () => {
      clearTimeout(flingTimer.current)
      clearTimeout(restTimer.current)
    },
    [],
  )

  /** Back to the middle with the spring transition, then at rest (no raised z-index, no transition). */
  const springBack = () => {
    setPhase('returning')
    setDx(0)
    clearTimeout(restTimer.current)
    restTimer.current = setTimeout(() => setPhase((p) => (p === 'returning' ? 'rest' : p)), RETURN_MS)
  }

  const onPointerDown = (e: PointerEvent<HTMLElement>) => {
    // A second finger while the first one swipes, or any non-primary touch: it neither starts a gesture nor
    // ends the one under way.
    const active = drag.current
    if ((active && active.pointerId !== e.pointerId && active.mode === 'swipe') || (e.pointerType === 'touch' && !e.isPrimary)) return
    moved.current = false
    drag.current = null
    const root = e.currentTarget
    selectedAtPress.current = selectionInside(root)
    // A right or middle button, or a press while the card flies out: not a gesture.
    if (e.button !== 0 || phase === 'flung') return
    const target = e.target as Element
    const hit = target.closest(INTERACTIVE)
    if (hit && root.contains(hit)) return
    const selecting = selectedAtPress.current || (e.pointerType === 'mouse' && overText(target, e.clientX, e.clientY))
    drag.current = {
      pointerId: e.pointerId,
      x0: e.clientX,
      y0: e.clientY,
      width: root.getBoundingClientRect().width,
      mode: selecting || !swipe ? 'ignore' : 'pending',
      samples: [{ x: e.clientX, t: e.timeStamp }],
    }
  }

  const onPointerMove = (e: PointerEvent<HTMLElement>) => {
    const d = drag.current
    if (!d || d.pointerId !== e.pointerId) return
    const ddx = e.clientX - d.x0
    const ddy = e.clientY - d.y0
    if (Math.max(Math.abs(ddx), Math.abs(ddy)) > TAP_SLOP) moved.current = true
    if (d.mode === 'pending' && moved.current) {
      // Only a drag that starts mostly sideways is a swipe; an upward/downward one is a scroll.
      d.mode = Math.abs(ddx) > Math.abs(ddy) ? 'swipe' : 'ignore'
      if (d.mode === 'swipe') {
        // A mouse drag from an empty part of the card may have begun selecting text: it is a swipe instead.
        window.getSelection?.()?.removeAllRanges()
        e.currentTarget.setPointerCapture?.(e.pointerId)
        setPhase('dragging')
      }
    }
    if (d.mode !== 'swipe') return
    // A long press that turned into a text selection (touch) is not a swipe after all.
    if (selectionInside(e.currentTarget)) {
      d.mode = 'ignore'
      springBack()
      return
    }
    d.samples.push({ x: e.clientX, t: e.timeStamp })
    while (d.samples.length > 2 && e.timeStamp - d.samples[0].t > VELOCITY_WINDOW_MS) d.samples.shift()
    setDx(ddx)
  }

  const fling = (dir: 1 | -1, width: number) => {
    if (!swipe) return
    // The handler of the card being swiped, even if the parent re-renders meanwhile.
    const done = dir > 0 ? swipe.onRight : swipe.onLeft
    setPhase('flung')
    setDx(dir * Math.max(width, 200) * 1.3)
    flingTimer.current = setTimeout(
      () => {
        done()
        // Still mounted (the parent kept this card, e.g. the grade was refused): show it again, without animation.
        setPhase('rest')
        setDx(0)
      },
      reducedMotion() ? FLING_MS / 2 : FLING_MS,
    )
  }

  const endDrag = (e: PointerEvent<HTMLElement>, cancelled: boolean) => {
    const d = drag.current
    if (!d || d.pointerId !== e.pointerId) return
    drag.current = null
    if (d.mode !== 'swipe') return
    const ddx = e.clientX - d.x0
    const first = d.samples[0]
    const velocity = (e.clientX - first.x) / Math.max(1, e.timeStamp - first.t)
    const far = Math.abs(ddx) > FLING_FRACTION * d.width
    const quick = Math.abs(velocity) > FLING_VELOCITY && Math.abs(ddx) > FLING_MIN_DX && Math.sign(velocity) === Math.sign(ddx)
    if (!cancelled && (far || quick)) {
      fling(ddx > 0 ? 1 : -1, d.width)
    } else {
      springBack()
    }
  }

  const onClick = (e: MouseEvent<HTMLElement>) => {
    if (moved.current) {
      moved.current = false
      return
    }
    const selected = selectedAtPress.current
    selectedAtPress.current = false
    // e.detail > 1: the second click of a double-click (which selects a word) is not another flip.
    if (phase === 'flung' || selected || e.detail > 1) return
    const root = e.currentTarget
    const hit = (e.target as Element).closest(INTERACTIVE)
    if ((hit && root.contains(hit)) || selectionInside(root)) return
    onFlip()
  }

  const style = { '--fc-dx': dx } as CSSProperties
  const phaseClass = phase === 'rest' ? '' : ` is-${phase}`

  return (
    <section
      ref={rootRef}
      className={`fc${flipped ? ' is-flipped' : ''}${swipe ? ' is-swipeable' : ''}${phaseClass}`}
      style={style}
      role="group"
      aria-label={flipped ? 'Thẻ: mặt sau' : 'Thẻ: mặt trước'}
      aria-roledescription="thẻ ghi nhớ"
      onClick={onClick}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => endDrag(e, false)}
      onPointerCancel={(e) => endDrag(e, true)}
      onLostPointerCapture={(e) => endDrag(e, true)}
      onDragStart={(e) => e.preventDefault()}
    >
      <div className="fc-inner">
        <div ref={frontRef} className="fc-face fc-face-front" aria-hidden={flipped} inert={flipped}>
          <div className="fc-face-body">{front}</div>
        </div>
        <div ref={backRef} className="fc-face fc-face-back" aria-hidden={!flipped} inert={!flipped}>
          <div className="fc-face-body">{back}</div>
        </div>
      </div>
      {swipe && (
        <>
          <span className="fc-tint fc-tint-left" aria-hidden="true" />
          <span className="fc-tint fc-tint-right" aria-hidden="true" />
          <span className="fc-label fc-label-left" aria-hidden="true">
            {swipe.leftLabel}
          </span>
          <span className="fc-label fc-label-right" aria-hidden="true">
            {swipe.rightLabel}
          </span>
        </>
      )}
      {corner && <div className="fc-corner">{corner}</div>}
      <button ref={flipButtonRef} type="button" className="fc-flip" onClick={onFlip} aria-keyshortcuts="Space">
        <Icon name="flip" />
        Lật thẻ
      </button>
      <p ref={liveRef} className="visually-hidden" aria-live="polite" />
    </section>
  )
}
