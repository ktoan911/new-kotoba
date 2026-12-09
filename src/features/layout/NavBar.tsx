import { useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'

interface NavItem {
  to: string
  label: string
  /** Kanji shown in a small genkō square as the icon (decorative). */
  glyph: string
  /** Path prefixes that belong to this tab ('/' matches only itself). */
  match: string[]
}

const ITEMS: NavItem[] = [
  { to: '/', label: 'Học hôm nay', glyph: '学', match: ['/'] },
  { to: '/practice', label: 'Luyện tập', glyph: '練', match: ['/practice'] },
  { to: '/lookup', label: 'Tra từ', glyph: '辞', match: ['/lookup'] },
  { to: '/decks', label: 'Kho từ', glyph: '庫', match: ['/decks', '/notes'] },
  { to: '/stats', label: 'Thống kê', glyph: '計', match: ['/stats'] },
  { to: '/settings', label: 'Cài đặt', glyph: '設', match: ['/settings', '/import', '/about'] },
]

function isActive(item: NavItem, pathname: string): boolean {
  return item.match.some((p) => (p === '/' ? pathname === '/' : pathname === p || pathname.startsWith(`${p}/`)))
}

function badgeText(n: number): string {
  return n > 99 ? '99+' : String(n)
}

/** Six-tab navigation (TK §9): bottom bar on phones, top bar from 768 px. Also owns the tab title. */
export default function NavBar({ dueCount }: { dueCount: number }) {
  const { pathname } = useLocation()

  useEffect(() => {
    document.title = dueCount > 0 ? `(${dueCount}) Kotoba` : 'Kotoba'
  }, [dueCount])

  return (
    <nav className="nav" aria-label="Điều hướng chính">
      <span className="nav-brand">Kotoba</span>
      <ul className="nav-list">
        {ITEMS.map((item) => {
          const active = isActive(item, pathname)
          const showBadge = item.to === '/' && dueCount > 0
          return (
            <li key={item.to}>
              <Link to={item.to} className="nav-link" aria-current={active ? 'page' : undefined}>
                <span className="nav-glyph" lang="ja" aria-hidden="true">
                  {item.glyph}
                </span>
                <span className="nav-label">{item.label}</span>
                {showBadge && (
                  <>
                    <span className="nav-badge" aria-hidden="true">
                      {badgeText(dueCount)}
                    </span>
                    <span className="visually-hidden">, còn {dueCount} thẻ</span>
                  </>
                )}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
