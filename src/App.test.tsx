import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import App from './App'
import { createDb, setDb } from './db/db'
import { newId } from './lib/ids'

describe('App', () => {
  beforeEach(() => {
    setDb(createDb(`t-${newId()}`))
  })

  afterEach(() => {
    window.location.hash = ''
  })

  it('mở Học hôm nay mặc định, có thanh điều hướng và tiêu đề tab', async () => {
    render(<App />)
    expect(within(screen.getByRole('navigation')).getAllByRole('link')).toHaveLength(6)
    expect(screen.getByRole('link', { name: /^Học hôm nay/ })).toHaveAttribute('aria-current', 'page')
    await waitFor(() => expect(document.title).toBe('Kotoba'))
  })

  it('tải trang Giới thiệu theo route #/about', async () => {
    window.location.hash = '#/about'
    render(<App />)
    expect(await screen.findByRole('heading', { level: 1, name: 'Giới thiệu' })).toBeInTheDocument()
  })

  it('Tra từ là trạng thái trống của giai đoạn 2', () => {
    window.location.hash = '#/lookup'
    render(<App />)
    expect(screen.getByText('Tính năng này có ở giai đoạn 2')).toBeInTheDocument()
  })

  it('Luyện tập là trạng thái trống của giai đoạn 3', () => {
    window.location.hash = '#/practice'
    render(<App />)
    expect(screen.getByText('Tính năng này có ở giai đoạn 3')).toBeInTheDocument()
  })

  it('route lạ quay về Học hôm nay', async () => {
    window.location.hash = '#/khong-co'
    render(<App />)
    await waitFor(() => expect(window.location.hash).toBe('#/'))
  })
})
