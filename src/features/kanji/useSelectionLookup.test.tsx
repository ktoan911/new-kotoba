import { describe, expect, it } from 'vitest'
import { useRef } from 'react'
import { act, render, screen } from '@testing-library/react'
import { useSelectionLookup } from './useSelectionLookup'

function Harness() {
  const cardRef = useRef<HTMLElement>(null)
  const found = useSelectionLookup(cardRef)
  return (
    <>
      <section ref={cardRef}>
        <p data-testid="kanji">学生です</p>
        <p data-testid="kana">がくせい</p>
      </section>
      <p data-testid="outside">先生</p>
      <output data-testid="found">{found ? found.text : 'null'}</output>
    </>
  )
}

/** Selects characters [from, to) of the text of one element, or from one element to another. */
function select(start: HTMLElement, from: number, end: HTMLElement = start, to = end.textContent!.length) {
  act(() => {
    const range = document.createRange()
    range.setStart(start.firstChild!, from)
    range.setEnd(end.firstChild!, to)
    const sel = document.getSelection()!
    sel.removeAllRanges()
    sel.addRange(range)
    document.dispatchEvent(new Event('selectionchange'))
  })
}

const found = () => screen.getByTestId('found').textContent

describe('useSelectionLookup', () => {
  it('gives the selected text when the selection lies inside the card and holds a kanji', () => {
    render(<Harness />)
    select(screen.getByTestId('kanji'), 0, screen.getByTestId('kanji'), 2)
    expect(found()).toBe('学生')
  })

  it('is null for a selection that ends outside the card', () => {
    render(<Harness />)
    select(screen.getByTestId('kanji'), 0, screen.getByTestId('outside'), 2)
    expect(found()).toBe('null')
    select(screen.getByTestId('outside'), 0)
    expect(found()).toBe('null')
  })

  it('is null for a kana-only selection', () => {
    render(<Harness />)
    select(screen.getByTestId('kana'), 0)
    expect(found()).toBe('null')
  })

  it('is null once the selection collapses', () => {
    render(<Harness />)
    select(screen.getByTestId('kanji'), 0, screen.getByTestId('kanji'), 2)
    expect(found()).toBe('学生')
    select(screen.getByTestId('kanji'), 1, screen.getByTestId('kanji'), 1)
    expect(found()).toBe('null')
  })
})
