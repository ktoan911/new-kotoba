import type { ReactNode } from 'react'

interface EmptyStateProps {
  title: string
  body?: ReactNode
  /** The next step, usually one or two buttons. */
  actions?: ReactNode
}

export default function EmptyState({ title, body, actions }: EmptyStateProps) {
  return (
    <section className="empty-state">
      <div className="empty-state-mark" lang="ja" aria-hidden="true">
        言
      </div>
      <h2 className="empty-state-title">{title}</h2>
      {body && <div className="empty-state-body">{body}</div>}
      {actions && <div className="empty-state-actions">{actions}</div>}
    </section>
  )
}
