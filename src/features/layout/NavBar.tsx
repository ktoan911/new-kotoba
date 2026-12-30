import { useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useAiReady } from '../../ai/config'
import Icon, { type IconName } from '../../ui/icons'

interface NavItem {
  to: string
  label: string
  icon: IconName
  /** Path prefixes that belong to this tab ('/' matches only itself). */
  match: string[]
}

const ITEMS: NavItem[] = [
  // Thống kê and Báo cáo tuần open from Học (the streak line) and from Cài đặt.
  { to: '/', label: 'Học', icon: 'study', match: ['/', '/luyen', '/quiz', '/stats', '/bao-cao-tuan'] },
  { to: '/decks', label: 'Kho từ', icon: 'decks', match: ['/decks', '/notes'] },
  { to: '/tra-tu', label: 'Tra từ', icon: 'search', match: ['/tra-tu'] },
  { to: '/settings', label: 'Cài đặt', icon: 'settings', match: ['/settings', '/import', '/about'] },
]

/** The fifth tab, only once an AI key is set up on this device (spec 2026-12-14 §5.8). */
const ASSISTANT: NavItem = { to: '/tro-ly', label: 'Trợ lý', icon: 'assistant', match: ['/tro-ly'] }

function isActive(item: NavItem, pathname: string): boolean {
  return item.match.some((p) => (p === '/' ? pathname === '/' : pathname === p || pathname.startsWith(`${p}/`)))
}

function badgeText(n: number): string {
  return n > 99 ? '99+' : String(n)
}

/**
 * Four-tab navigation (five with the Trợ lý) (spec §5.6): a bottom tab bar on phones, a top bar with the Kotoba logo from 768 px.
 * Also owns the tab title.
 */
export default function NavBar({ dueCount }: { dueCount: number }) {
  const { pathname } = useLocation()
  const aiReady = useAiReady()
  const items = aiReady ? [...ITEMS.slice(0, 3), ASSISTANT, ITEMS[3]] : ITEMS

  useEffect(() => {
    document.title = dueCount > 0 ? `(${dueCount}) Kotoba` : 'Kotoba'
  }, [dueCount])

  return (
    <nav className="nav" aria-label="Điều hướng chính">
      <div className="nav-inner">
        <span className="nav-brand">
          <span className="nav-logo" lang="ja" aria-hidden="true">
            言
          </span>
          <span className="nav-wordmark">Kotoba</span>
        </span>
        <ul className="nav-list">
          {items.map((item) => {
            const active = isActive(item, pathname)
            const showBadge = item.to === '/' && dueCount > 0
            return (
              <li key={item.to}>
                <Link to={item.to} className="nav-link" aria-current={active ? 'page' : undefined}>
                  <span className="nav-icon">
                    <Icon name={item.icon} />
                    {showBadge && (
                      <span className="nav-badge" aria-hidden="true">
                        {badgeText(dueCount)}
                      </span>
                    )}
                  </span>
                  <span className="nav-label">{item.label}</span>
                  {showBadge && <span className="visually-hidden">, còn {dueCount} thẻ</span>}
                </Link>
              </li>
            )
          })}
        </ul>
      </div>
    </nav>
  )
}
