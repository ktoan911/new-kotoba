import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import Icon, { type IconName } from '../../ui/icons'

export type DeckAction = 'edit' | 'newPerDay' | 'merge' | 'archive' | 'exportTsv' | 'import' | 'delete'

interface DeckMenuProps {
  /** Deck path, for the button's accessible name. */
  label: string
  archived: boolean
  onAction: (action: DeckAction) => void
}

function items(archived: boolean): [DeckAction, string, IconName][] {
  return [
    ['edit', 'Đổi tên, mô tả, màu', 'edit'],
    ['newPerDay', 'Từ mới mỗi ngày', 'calendar'],
    ['merge', 'Gộp vào…', 'decks'],
    ['archive', archived ? 'Bỏ lưu trữ' : 'Lưu trữ', 'storage'],
    ['exportTsv', 'Xuất (.tsv)', 'download'],
    ['import', 'Nhập vào tập này', 'upload'],
    ['delete', 'Xóa tập', 'trash'],
  ]
}

/** The "⋯" menu of a deck: a menu button with arrow keys, Esc and click-outside to close. */
export default function DeckMenu({ label, archived, onAction }: DeckMenuProps) {
  const [open, setOpen] = useState(false)
  const menuId = useId()
  const buttonRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLUListElement>(null)

  useEffect(() => {
    if (!open) return
    menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus()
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

  const choose = (action: DeckAction) => {
    close()
    onAction(action)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLUListElement>) => {
    const list = [...(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])]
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
    <div className="deck-menu">
      <button
        ref={buttonRef}
        type="button"
        className="icon-btn deck-menu-button"
        aria-label={`Thao tác với tập ${label}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((o) => !o)}
      >
        <Icon name="more" />
      </button>
      {open && (
        <ul ref={menuRef} id={menuId} className="deck-menu-list" role="menu" aria-label={`Tập ${label}`} onKeyDown={onKeyDown}>
          {items(archived).map(([action, text, icon]) => (
            <li key={action} role="none">
              <button
                type="button"
                role="menuitem"
                tabIndex={-1}
                className={action === 'delete' ? 'deck-menu-item deck-menu-danger' : 'deck-menu-item'}
                onClick={() => choose(action)}
              >
                <Icon name={icon} />
                {text}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
