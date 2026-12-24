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

  it('mở màn Học mặc định, có thanh điều hướng và tiêu đề tab', async () => {
    render(<App />)
    expect(within(screen.getByRole('navigation')).getAllByRole('link')).toHaveLength(4)
    expect(screen.getByRole('link', { name: /^Học/ })).toHaveAttribute('aria-current', 'page')
    await waitFor(() => expect(document.title).toBe('Kotoba'))
  })

  it('một lỗi khi đếm thẻ không làm sập app: thanh điều hướng vẫn còn và mở được Cài đặt', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const d = getDb()
    await d.decks.add({ id: 'a', name: 'Bài 1', archived: false, createdAt: 0 })
    const note = await addNote(d, 'a', { front: '猫', back: 'mèo' })
    // A card without its schedule: building the queue throws on every load.
    await d.cards.put({ id: 'broken', noteId: note.id, suspended: false } as unknown as Card)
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

  it('#/lookup (đường dẫn cũ) mở Tra từ', async () => {
    window.location.hash = '#/lookup'
    render(<App />)
    await waitFor(() => expect(window.location.hash).toBe('#/tra-tu'))
    expect(await screen.findByRole('heading', { level: 1, name: 'Tra từ' })).toBeInTheDocument()
  })

  it.each(['#/practice'])('%s quay về màn Học', async (hash) => {
    window.location.hash = hash
    render(<App />)
    await waitFor(() => expect(window.location.hash).toBe('#/'))
    expect(screen.getByRole('link', { name: /^Học/ })).toHaveAttribute('aria-current', 'page')
  })

  it('route lạ quay về Học hôm nay', async () => {
    window.location.hash = '#/khong-co'
    render(<App />)
    await waitFor(() => expect(window.location.hash).toBe('#/'))
  })
})
