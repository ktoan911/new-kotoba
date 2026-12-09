import type { ReactNode } from 'react'

interface BannerProps {
  tone?: 'info' | 'warning'
  children: ReactNode
  actions?: ReactNode
  /** Shows a close button when given. */
  onDismiss?: () => void
}

/** Strip at the top of a page for reminders and warnings (study reminder, backup, overload). */
export default function Banner({ tone = 'info', children, actions, onDismiss }: BannerProps) {
  return (
    <div className={`banner banner-${tone}`}>
      <div className="banner-text">{children}</div>
      {actions && <div className="banner-actions">{actions}</div>}
      {onDismiss && (
        <button type="button" className="banner-close" aria-label="Đóng" onClick={onDismiss}>
          <span aria-hidden="true">×</span>
        </button>
      )}
    </div>
  )
}
