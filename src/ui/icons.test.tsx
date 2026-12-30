import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import Icon, { ICON_NAMES } from './icons'

describe('Icon', () => {
  it('có đủ bộ icon các màn sau cần', () => {
    expect([...ICON_NAMES].sort()).toEqual(
      [
        ...['close', 'decks', 'edit', 'flip', 'kanji', 'next', 'plus', 'prev', 'settings', 'shuffle', 'speaker', 'stats', 'study', 'undo'],
        ...['more', 'search', 'upload', 'download', 'check', 'alert', 'info', 'calendar', 'bell', 'palette', 'storage', 'trash', 'file', 'down', 'sync', 'star', 'assistant', 'chat', 'image', 'quiz'],
      ].sort(),
    )
  })

  it.each(ICON_NAMES)('%s là SVG trang trí: ẩn với trình đọc màn hình, không nhận focus, vẽ bằng currentColor', (name) => {
    const { container } = render(<Icon name={name} />)
    const svg = container.querySelector('svg')!
    expect(svg).toHaveAttribute('aria-hidden', 'true')
    expect(svg).toHaveAttribute('focusable', 'false')
    expect(svg).toHaveClass('icon')
    expect(svg.childElementCount).toBeGreaterThan(0)
    expect(svg.outerHTML).not.toMatch(/#[0-9a-f]{3,6}\b/i)
  })

  it('nhận cỡ và class thêm', () => {
    const { container } = render(<Icon name="plus" size={32} className="extra" />)
    const svg = container.querySelector('svg')!
    expect(svg).toHaveAttribute('width', '32')
    expect(svg).toHaveAttribute('height', '32')
    expect(svg).toHaveClass('icon', 'extra')
  })
})
