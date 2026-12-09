import { afterEach, describe, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import NavBar from './NavBar'

const LABELS = ['Học hôm nay', 'Luyện tập', 'Tra từ', 'Kho từ', 'Thống kê', 'Cài đặt']

function renderNav(dueCount: number, path = '/') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <NavBar dueCount={dueCount} />
    </MemoryRouter>,
  )
}

describe('NavBar', () => {
  afterEach(() => {
    document.title = ''
  })

  it('có đúng sáu liên kết theo thứ tự', () => {
    renderNav(0)
    const links = within(screen.getByRole('navigation')).getAllByRole('link')
    expect(links).toHaveLength(6)
    links.forEach((link, i) => expect(link).toHaveAccessibleName(new RegExp(`^${LABELS[i]}`)))
  })

  it('trỏ tới đúng route', () => {
    renderNav(0)
    const hrefs = within(screen.getByRole('navigation'))
      .getAllByRole('link')
      .map((a) => a.getAttribute('href'))
    expect(hrefs).toEqual(['/', '/practice', '/lookup', '/decks', '/stats', '/settings'])
  })

  it('huy hiệu hiện số thẻ còn lại và tiêu đề tab có số', () => {
    renderNav(12)
    const study = screen.getByRole('link', { name: /^Học hôm nay/ })
    expect(within(study).getByText('12')).toBeInTheDocument()
    expect(study).toHaveAccessibleName('Học hôm nay, còn 12 thẻ')
    expect(document.title).toBe('(12) Kotoba')
  })

  it('không có huy hiệu và tiêu đề là "Kotoba" khi hết thẻ', () => {
    renderNav(0)
    expect(screen.getByRole('link', { name: /^Học hôm nay/ })).toHaveAccessibleName('Học hôm nay')
    expect(document.title).toBe('Kotoba')
  })

  it('đánh dấu mục đang mở, kể cả trang con', () => {
    renderNav(0, '/notes/abc')
    expect(screen.getByRole('link', { name: 'Kho từ' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: /^Học hôm nay/ })).not.toHaveAttribute('aria-current')
  })

  it('Nhập và Giới thiệu thuộc mục Cài đặt', () => {
    renderNav(0, '/about')
    expect(screen.getByRole('link', { name: 'Cài đặt' })).toHaveAttribute('aria-current', 'page')
  })
})
