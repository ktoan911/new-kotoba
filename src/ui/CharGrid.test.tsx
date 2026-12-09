import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import CharGrid from './CharGrid'

describe('CharGrid', () => {
  it('mỗi ký tự một ô, gắn lang="ja"', () => {
    const { container } = render(<CharGrid text="勉強" size="lg" />)
    const grid = container.firstElementChild as HTMLElement
    expect(grid).toHaveAttribute('lang', 'ja')
    expect(grid).toHaveTextContent('勉強')
    const cells = grid.querySelectorAll('.char-cell')
    expect([...cells].map((c) => c.textContent)).toEqual(['勉', '強'])
  })

  it('không tách đôi ký tự ngoài BMP', () => {
    const { container } = render(<CharGrid text="𠮟る" size="md" />)
    const cells = container.querySelectorAll('.char-cell')
    expect([...cells].map((c) => c.textContent)).toEqual(['𠮟', 'る'])
  })
})
