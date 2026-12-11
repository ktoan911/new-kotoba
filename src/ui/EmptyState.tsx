import type { ReactNode } from 'react'
import Icon, { type IconName } from './icons'

interface EmptyStateProps {
  title: string
  body?: ReactNode
  /** The next step, usually one or two buttons. */
  actions?: ReactNode
  /** Drawn in the tile above the title; without it the tile shows the 言 of the logo. */
  icon?: IconName
}

export default function EmptyState({ title, body, actions, icon }: EmptyStateProps) {
  return (
    <section className="empty-state">
      {icon ? (
        <div className="empty-state-mark">
          <Icon name={icon} />
        </div>
      ) : (
        <div className="empty-state-mark" lang="ja" aria-hidden="true">
          言
        </div>
      )}
      <h2 className="empty-state-title">{title}</h2>
      {body && <div className="empty-state-body">{body}</div>}
      {actions && <div className="empty-state-actions">{actions}</div>}
    </section>
  )
}
