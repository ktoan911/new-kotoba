import { afterEach, describe, expect, it, vi } from 'vitest'
import { useRef } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import SelectionChip from './SelectionChip'

function Harness({ onOpen }: { onOpen: (text: string) => void }) {
  const cardRef = useRef<HTMLElement>(null)
  return (
    <>
      <section ref={cardRef}>
        <p data-testid="text">学生</p>
      </section>
      <SelectionChip cardRef={cardRef} onOpen={onOpen} />
    </>
  )
}

function setSelection(select: boolean) {
  act(() => {
    const sel = document.getSelection()!
    sel.removeAllRanges()
    if (select) {
      const range = document.createRange()
      range.selectNodeContents(screen.getByTestId('text').firstChild!)
      sel.addRange(range)
    }
    document.dispatchEvent(new Event('selectionchange'))
  })
}

const chip = () => screen.queryByRole('button', { name: 'Tra Hán tự' })

/** A touch press and release on the chip, without the click (it comes later on touch browsers). */
function touchPressAndLift() {
  const el = chip()!
  fireEvent.pointerDown(el, { pointerType: 'touch', isPrimary: true, button: 0 })
  fireEvent.pointerUp(el, { pointerType: 'touch', isPrimary: true, button: 0 })
}

afterEach(() => {
  vi.useRealTimers()
})

describe('SelectionChip', () => {
  it('stays, with the selected text, when a tap clears the selection before its click comes', () => {
    vi.useFakeTimers()
    const onOpen = vi.fn()
    render(<Harness onOpen={onOpen} />)
    setSelection(true)
    touchPressAndLift()
    setSelection(false)
    act(() => vi.advanceTimersByTime(300))
    expect(chip()).toBeInTheDocument()
    fireEvent.click(chip()!)
    expect(onOpen).toHaveBeenCalledWith('学生')
    expect(chip()).not.toBeInTheDocument()
  })

  it('goes once a press without a click is long over, or at the next press elsewhere', () => {
    vi.useFakeTimers()
    render(<Harness onOpen={() => {}} />)
    setSelection(true)
    touchPressAndLift()
    setSelection(false)
    act(() => vi.advanceTimersByTime(1000))
    expect(chip()).not.toBeInTheDocument()

    setSelection(true)
    touchPressAndLift()
    setSelection(false)
    fireEvent.pointerDown(document.body, { pointerType: 'touch', isPrimary: true, button: 0 })
    expect(chip()).not.toBeInTheDocument()
  })
})
