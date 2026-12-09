import { useSyncExternalStore } from 'react'
import { toast, type ToastItem } from './toast-store'

function ToastView({ item }: { item: ToastItem }) {
  const runAction = () => {
    toast.dismiss(item.id)
    item.onAction?.()
  }
  return (
    <div className="toast">
      <p className="toast-message">{item.message}</p>
      {item.actionLabel && (
        <button type="button" className="toast-action" onClick={runAction}>
          {item.actionLabel}
        </button>
      )}
      <button type="button" className="toast-close" aria-label="Đóng thông báo" onClick={() => toast.dismiss(item.id)}>
        <span aria-hidden="true">×</span>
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
