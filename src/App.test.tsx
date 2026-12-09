import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import App from './App'

describe('App', () => {
  it('hiện tiêu đề ứng dụng', () => {
    render(<App />)
    expect(screen.getByText('Kotoba mỗi ngày')).toBeInTheDocument()
  })
})
