import { useEffect, useRef, useSyncExternalStore, type FocusEvent } from 'react'
import Icon from './icons'
import { toast, type ToastItem } from './toast-store'

function ToastView({ item }: { item: ToastItem }) {
  const actionRef = useRef<HTMLButtonElement>(null)
  // The countdown runs only while the pointer is elsewhere and focus is outside the toast.
  const hold = useRef({ hover: false, focus: false })
  const update = (patch: Partial<typeof hold.current>) => {
    hold.current = { ...hold.current, ...patch }
    if (hold.current.hover || hold.current.focus) toast.pause(item.id)
    else toast.resume(item.id)
  }

  useEffect(() => {
    if (item.focusAction) actionRef.current?.focus()
  }, [item.focusAction])

  const runAction = () => {
    toast.dismiss(item.id)
    item.onAction?.()
  }
  const onBlur = (e: FocusEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) update({ focus: false })
  }
  return (
    <div
      className="toast"
      onMouseEnter={() => update({ hover: true })}
      onMouseLeave={() => update({ hover: false })}
      onFocus={() => update({ focus: true })}
      onBlur={onBlur}
    >
      <p className="toast-message">{item.message}</p>
      {item.actionLabel && (
        <button ref={actionRef} type="button" className="toast-action" onClick={runAction}>
          {item.actionLabel}
        </button>
      )}
      <button
        type="button"
        className="icon-btn toast-close"
        aria-label="Đóng thông báo"
        onClick={() => toast.dismiss(item.id)}
      >
        <Icon name="close" />
      </button>
    </div>
  )
}

/** Live region for `toast.show(...)`; mounted once so it exists before any message appears. */
export default function Toaster() {
  const items = useSyncExternalStore(toast.subscribe, toast.getSnapshot)
  return (
    <div className="toast-region" aria-live="polite">
      {items.map((item) => (
        <ToastView key={item.id} item={item} />
      ))}
    </div>
  )
}
