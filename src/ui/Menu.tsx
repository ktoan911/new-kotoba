import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import Icon, { type IconName } from './icons'

export interface MenuItem<K extends string> {
  key: K
  label: string
  icon: IconName
  danger?: boolean
  disabled?: boolean
}

interface MenuProps<K extends string> {
  /** Accessible name of the ⋯ button. */
  buttonLabel: string
  /** Accessible name of the menu. */
  menuLabel: string
  items: MenuItem<K>[]
  onSelect: (key: K) => void
  /** Opens above the button (for a bar at the bottom of the screen). */
  up?: boolean
  className?: string
}

/**
 * A "⋯" menu button (styles/menu.css): arrow keys, Home/End, Esc and click-outside to close, Tab leaves.
 * Disabled items are skipped by the arrow keys.
 */
export default function Menu<K extends string>({ buttonLabel, menuLabel, items, onSelect, up, className }: MenuProps<K>) {
  const [open, setOpen] = useState(false)
  const menuId = useId()
  const buttonRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLUListElement>(null)

  const enabled = () => [...(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? [])]

  useEffect(() => {
    if (!open) return
    enabled()[0]?.focus()
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node
      if (!menuRef.current?.contains(target) && !buttonRef.current?.contains(target)) setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [open])

  /** Focus goes back to the button before anything else opens, so a dialog returns focus there. */
  const close = () => {
    setOpen(false)
    buttonRef.current?.focus()
  }

  const choose = (key: K) => {
    close()
    onSelect(key)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLUListElement>) => {
    const list = enabled()
    const index = list.indexOf(document.activeElement as HTMLElement)
    const focusAt = (i: number) => list[(i + list.length) % list.length]?.focus()
    if (e.key === 'ArrowDown') focusAt(index + 1)
    else if (e.key === 'ArrowUp') focusAt(index - 1)
    else if (e.key === 'Home') focusAt(0)
    else if (e.key === 'End') focusAt(list.length - 1)
    else if (e.key === 'Escape') close()
    else if (e.key === 'Tab') setOpen(false)
    else return
    if (e.key !== 'Tab') e.preventDefault()
  }

  return (
    <div className={className ? `menu ${className}` : 'menu'}>
      <button
        ref={buttonRef}
        type="button"
        className="icon-btn menu-button"
        aria-label={buttonLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((o) => !o)}
      >
        <Icon name="more" />
      </button>
      {open && (
        <ul
          ref={menuRef}
          id={menuId}
          className={up ? 'menu-list menu-list-up' : 'menu-list'}
          role="menu"
          aria-label={menuLabel}
          onKeyDown={onKeyDown}
        >
          {items.map((item) => (
            <li key={item.key} role="none">
              <button
                type="button"
                role="menuitem"
                tabIndex={-1}
                disabled={item.disabled}
                className={item.danger ? 'menu-item menu-item-danger' : 'menu-item'}
                onClick={() => choose(item.key)}
              >
                <Icon name={item.icon} />
                {item.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
