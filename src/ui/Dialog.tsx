import { useEffect, useId, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import Icon from './icons'

interface DialogProps {
  open: boolean
  title: string
  onClose: () => void
  children?: ReactNode
  /** Buttons for the footer, e.g. Hủy + the confirming action. */
  actions?: ReactNode
}

const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

function focusables(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)]
}

function Panel({ title, onClose, children, actions }: Omit<DialogProps, 'open'>) {
  const titleId = useId()
  const backdropRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  // Read during the first render, before anything inside the dialog can take focus.
  const [opener] = useState(() => document.activeElement as HTMLElement | null)

  // Make the page behind inert (no focus, no clicks, hidden from screen readers), focus the first
  // field, and undo both on close. Only the elements this dialog made inert are restored.
  useEffect(() => {
    const backdrop = backdropRef.current
    const panel = panelRef.current
    if (!backdrop || !panel) return
    const madeInert = [...document.body.children].filter((el) => el !== backdrop && !el.hasAttribute('inert'))
    for (const el of madeInert) el.setAttribute('inert', '')
    const first = focusables(panel).find((el) => el !== closeRef.current)
    ;(first ?? panel).focus()
    return () => {
      for (const el of madeInert) el.removeAttribute('inert')
      if (opener?.isConnected) opener.focus()
    }
  }, [opener])

  // Esc and Tab are handled on the document (capture phase), so they keep working even when focus
  // has dropped to <body>, and page-level shortcuts never see them while the dialog is open.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const panel = panelRef.current
      // A dialog opened on top of this one makes this backdrop inert; let the top one handle keys.
      if (!panel || backdropRef.current?.closest('[inert]')) return
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        onClose()
        return
      }
      if (e.key !== 'Tab') return
      e.stopPropagation()
      const items = focusables(panel)
      if (items.length === 0) {
        e.preventDefault()
        panel.focus()
        return
      }
      const first = items[0]
      const last = items[items.length - 1]
      const active = document.activeElement
      const inside = active instanceof Node && panel.contains(active)
      if (!inside) {
        e.preventDefault()
        ;(e.shiftKey ? last : first).focus()
      } else if (e.shiftKey && (active === first || active === panel)) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && active === last) {
        e.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown, true)
    return () => document.removeEventListener('keydown', onKeyDown, true)
  }, [onClose])

  // Clicking the backdrop must not move focus to <body>.
  const onBackdropMouseDown = (e: MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) e.preventDefault()
  }

  return (
    <div ref={backdropRef} className="dialog-backdrop" onMouseDown={onBackdropMouseDown}>
      <div
        ref={panelRef}
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <div className="dialog-header">
          <h2 id={titleId} className="dialog-title">
            {title}
          </h2>
          <button ref={closeRef} type="button" className="icon-btn dialog-close" aria-label="Đóng" onClick={onClose}>
            <Icon name="close" />
          </button>
        </div>
        <div className="dialog-body">{children}</div>
        {actions && <div className="dialog-actions">{actions}</div>}
      </div>
    </div>
  )
}

/** Modal dialog (a bottom sheet under 600 px): page behind is inert, focus is trapped, Esc closes, focus returns to the opener. */
export default function Dialog({ open, ...rest }: DialogProps) {
  if (!open) return null
  return createPortal(<Panel {...rest} />, document.body)
}
