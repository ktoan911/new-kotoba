import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import Flashcard from './Flashcard'

const WIDTH = 400

function Harness({ onLeft = () => {}, onRight = () => {} }: { onLeft?: () => void; onRight?: () => void }) {
  const [flipped, setFlipped] = useState(false)
  return (
    <Flashcard
      front={<p lang="ja">猫</p>}
      back={<p>con mèo</p>}
      flipped={flipped}
      onFlip={() => setFlipped((f) => !f)}
      swipe={{ onLeft, onRight, leftLabel: 'Chưa thuộc', rightLabel: 'Đã thuộc' }}
      corner={
        <button type="button" aria-label="Phát âm">
          loa
        </button>
      }
    />
  )
}

const card = () => screen.getByRole('group', { name: /^Thẻ: mặt/ })

/** Gives the card a size: jsdom lays nothing out. */
function sizeCard() {
  vi.spyOn(card(), 'getBoundingClientRect').mockReturnValue({
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    right: WIDTH,
    bottom: 300,
    width: WIDTH,
    height: 300,
    toJSON: () => ({}),
  })
}

/** A pointer drag from (100, 100) by (dx, dy), in a few moves, then the click a browser sends after it. */
function drag(dx: number, dy = 0) {
  const el = card()
  const at = (f: number) => ({ pointerId: 1, isPrimary: true, button: 0, clientX: 100 + dx * f, clientY: 100 + dy * f })
  fireEvent.pointerDown(el, at(0))
  for (const f of [0.1, 0.3, 0.6, 1]) fireEvent.pointerMove(el, at(f))
  fireEvent.pointerUp(el, at(1))
  fireEvent.click(el)
}

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('Flashcard — lật', () => {
  it('chạm lật sang mặt sau, chạm lần nữa lật lại mặt trước', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    expect(card()).toHaveAccessibleName('Thẻ: mặt trước')
    await user.click(screen.getByText('猫'))
    expect(card()).toHaveAccessibleName('Thẻ: mặt sau')
    await user.click(screen.getByText('con mèo'))
    expect(card()).toHaveAccessibleName('Thẻ: mặt trước')
  })

  it('mặt đang ẩn bị ẩn khỏi trình đọc màn hình; vùng aria-live đọc mặt đang hiện', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    const live = card().querySelector('[aria-live="polite"]')!
    expect(screen.getByText('con mèo').closest('[aria-hidden]')).toHaveAttribute('aria-hidden', 'true')
    expect(screen.getByText('猫').closest('[aria-hidden]')).toHaveAttribute('aria-hidden', 'false')
    await user.click(card())
    expect(screen.getByText('猫').closest('[aria-hidden]')).toHaveAttribute('aria-hidden', 'true')
    expect(live).toHaveTextContent('Mặt sau: con mèo')
    await user.click(card())
    expect(live).toHaveTextContent('Mặt trước: 猫')
  })

  it('nút "Lật thẻ" lật qua lại', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('button', { name: 'Lật thẻ' }))
    expect(card()).toHaveAccessibleName('Thẻ: mặt sau')
    await user.click(screen.getByRole('button', { name: 'Lật thẻ' }))
    expect(card()).toHaveAccessibleName('Thẻ: mặt trước')
  })

  it('bấm nút bên trong thẻ (góc) không lật', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('button', { name: 'Phát âm' }))
    expect(card()).toHaveAccessibleName('Thẻ: mặt trước')
  })

  it('không lật khi đang có chữ được bôi đen trong thẻ', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    const text = screen.getByText('猫').firstChild!
    vi.spyOn(window, 'getSelection').mockReturnValue({
      isCollapsed: false,
      rangeCount: 1,
      anchorNode: text,
      focusNode: text,
      toString: () => '猫',
      removeAllRanges: () => {},
    } as unknown as Selection)
    await user.click(screen.getByText('猫'))
    expect(card()).toHaveAccessibleName('Thẻ: mặt trước')
  })

  it('vẫn lật khi vùng bôi đen nằm ngoài thẻ', async () => {
    const user = userEvent.setup()
    const outside = document.createTextNode('ngoài')
    document.body.append(outside)
    try {
      render(<Harness />)
      vi.spyOn(window, 'getSelection').mockReturnValue({
        isCollapsed: false,
        rangeCount: 1,
        anchorNode: outside,
        focusNode: outside,
        toString: () => 'ngoài',
        removeAllRanges: () => {},
      } as unknown as Selection)
      await user.click(screen.getByText('猫'))
      expect(card()).toHaveAccessibleName('Thẻ: mặt sau')
    } finally {
      outside.remove()
    }
  })
})

describe('Flashcard — vuốt', () => {
  it('kéo sang phải 300 px trên thẻ rộng 400 px: gọi onRight, không lật', () => {
    vi.useFakeTimers()
    const onLeft = vi.fn()
    const onRight = vi.fn()
    render(<Harness onLeft={onLeft} onRight={onRight} />)
    sizeCard()
    drag(300)
    act(() => vi.advanceTimersByTime(500))
    expect(onRight).toHaveBeenCalledTimes(1)
    expect(onLeft).not.toHaveBeenCalled()
    expect(card()).toHaveAccessibleName('Thẻ: mặt trước')
  })

  it('kéo sang trái 300 px: gọi onLeft', () => {
    vi.useFakeTimers()
    const onLeft = vi.fn()
    const onRight = vi.fn()
    render(<Harness onLeft={onLeft} onRight={onRight} />)
    sizeCard()
    drag(-300)
    act(() => vi.advanceTimersByTime(500))
    expect(onLeft).toHaveBeenCalledTimes(1)
    expect(onRight).not.toHaveBeenCalled()
  })

  it('kéo 50 px rồi thả: bật về, không chấm, không lật', () => {
    vi.useFakeTimers()
    const onLeft = vi.fn()
    const onRight = vi.fn()
    render(<Harness onLeft={onLeft} onRight={onRight} />)
    sizeCard()
    drag(50)
    act(() => vi.advanceTimersByTime(500))
    expect(onLeft).not.toHaveBeenCalled()
    expect(onRight).not.toHaveBeenCalled()
    expect(card()).toHaveAccessibleName('Thẻ: mặt trước')
  })

  it('kéo dọc không chấm và không lật', () => {
    vi.useFakeTimers()
    const onLeft = vi.fn()
    const onRight = vi.fn()
    render(<Harness onLeft={onLeft} onRight={onRight} />)
    sizeCard()
    drag(40, 300)
    act(() => vi.advanceTimersByTime(500))
    expect(onLeft).not.toHaveBeenCalled()
    expect(onRight).not.toHaveBeenCalled()
    expect(card()).toHaveAccessibleName('Thẻ: mặt trước')
  })

  it('vuốt nhanh (trên 0,5 px/ms, quá 60 px) cũng chấm dù chưa tới 35% bề rộng', () => {
    vi.useFakeTimers()
    const onRight = vi.fn()
    render(<Harness onRight={onRight} />)
    sizeCard()
    const el = card()
    fireEvent.pointerDown(el, { pointerId: 1, button: 0, clientX: 100, clientY: 100, timeStamp: 0 })
    fireEvent.pointerMove(el, { pointerId: 1, clientX: 120, clientY: 100 })
    fireEvent.pointerMove(el, { pointerId: 1, clientX: 180, clientY: 100 })
    fireEvent.pointerUp(el, { pointerId: 1, clientX: 180, clientY: 100 })
    act(() => vi.advanceTimersByTime(500))
    expect(onRight).toHaveBeenCalledTimes(1)
  })

  it('không có swipe thì kéo không làm gì, và cũng không lật', () => {
    const onFlip = vi.fn()
    render(<Flashcard front="a" back="b" flipped={false} onFlip={onFlip} />)
    sizeCard()
    drag(300)
    expect(onFlip).not.toHaveBeenCalled()
  })

  it('cardRef nhận phần tử của thẻ', () => {
    let el: HTMLElement | null = null
    render(<Flashcard front="a" back="b" flipped={false} onFlip={() => {}} cardRef={(e) => void (el = e)} />)
    expect(el).toBe(card())
  })
})
