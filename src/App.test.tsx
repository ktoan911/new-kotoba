import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import App from './App'
import { createDb, getDb, setDb } from './db/db'
import { addNote } from './db/notes'
import type { Card } from './db/types'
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

  it('một lỗi khi đếm thẻ không làm sập app: thanh điều hướng vẫn còn và mở được Cài đặt', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const d = getDb()
    await d.decks.add({ id: 'a', name: 'Bài 1', archived: false, createdAt: 0 })
    const note = await addNote(d, 'a', { word: '猫', reading: 'ねこ', meaning: 'mèo', tags: [], examples: [] })
    // A card without its schedule: building the queue throws on every load.
    await d.cards.put({ id: 'broken', noteId: note.id, kind: 'recognize', suspended: false } as unknown as Card)
    window.location.hash = '#/about'
    render(<App />)
    expect(await screen.findByRole('heading', { level: 1, name: 'Giới thiệu' })).toBeInTheDocument()
    await new Promise((r) => setTimeout(r, 100))
    expect(screen.getByRole('navigation')).toBeInTheDocument()
    expect(screen.queryByText('Đã có lỗi xảy ra. Hãy tải lại trang.')).not.toBeInTheDocument()
    expect(console.warn).toHaveBeenCalledWith('Kotoba: không đếm được số thẻ cần học', expect.anything())
    vi.restoreAllMocks()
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
