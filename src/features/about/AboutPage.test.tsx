import { describe, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import AboutPage from './AboutPage'

/** Requirements §8.1: every data source with its license. */
const SOURCES: [name: RegExp, license: RegExp][] = [
  [/jmdict-simplified/, /EDRDG.*CC BY-SA/],
  [/Unihan/, /Giấy phép Unicode/],
  [/hanzi-writer-data/, /AnimCJK/],
  [/KanjiCanvas/, /MIT/],
  [/Kanjium/, /CC BY-SA 4\.0/],
  [/kanji-data/, /README/],
  [/kanji-frequency/, /CC BY 4\.0/],
  [/Tatoeba/, /CC BY 2\.0 FR.*CC0/],
  [/TALPCo/, /CC BY 4\.0/],
]

const LIBRARIES: [name: RegExp, license: RegExp][] = [
  [/^React$/, /MIT/],
  [/^Dexie/, /Apache-2\.0/],
  [/^ts-fsrs$/, /MIT/],
  [/Workbox/, /MIT/],
]

function rowOf(table: HTMLElement, name: RegExp): HTMLElement {
  const row = within(table)
    .getAllByRole('row')
    .find((r) => {
      const first = within(r).queryAllByRole('cell')[0]
      return first !== undefined && name.test(first.textContent ?? '')
    })
  if (!row) throw new Error(`không thấy dòng ${name}`)
  return row
}

describe('AboutPage', () => {
  it('liệt kê mọi nguồn dữ liệu ở §8.1 kèm giấy phép', () => {
    render(<AboutPage />)
    const table = screen.getByRole('table', { name: /Nguồn dữ liệu từ điển/ })
    for (const [name, license] of SOURCES) {
      expect(rowOf(table, name)).toHaveTextContent(license)
    }
    expect(table).toHaveTextContent('EDRDG')
  })

  it('ghi rõ dữ liệu từ điển dùng từ giai đoạn 2', () => {
    render(<AboutPage />)
    expect(screen.getByText(/dùng từ giai đoạn 2/)).toBeInTheDocument()
  })

  it('liệt kê thư viện dùng ở giai đoạn 1 kèm giấy phép', () => {
    render(<AboutPage />)
    const table = screen.getByRole('table', { name: /Thư viện/ })
    for (const [name, license] of LIBRARIES) {
      expect(rowOf(table, name)).toHaveTextContent(license)
    }
  })

  it('liệt kê hai phông chữ đang dùng theo giấy phép SIL OFL', () => {
    render(<AboutPage />)
    const table = screen.getByRole('table', { name: /Phông chữ/ })
    expect(within(table).getAllByRole('row')).toHaveLength(3)
    for (const font of [/Be Vietnam Pro/, /Noto Sans JP/]) {
      expect(rowOf(table, font)).toHaveTextContent(/SIL OFL/)
    }
  })

  it('ghi nguồn dữ liệu Hán tự KANJIDIC2 (EDRDG, CC BY-SA 4.0) kèm liên kết', () => {
    render(<AboutPage />)
    const heading = screen.getByRole('heading', { name: 'Dữ liệu Hán tự' })
    const section = heading.nextElementSibling as HTMLElement
    expect(section).toHaveTextContent(/Dữ liệu Hán tự: KANJIDIC2 © EDRDG, giấy phép CC BY-SA 4\.0/)
    expect(within(section).getByRole('link', { name: 'KANJIDIC2' })).toHaveAttribute(
      'href',
      'https://www.edrdg.org/wiki/index.php/KANJIDIC_Project',
    )
    expect(within(section).getByRole('link', { name: 'CC BY-SA 4.0' })).toHaveAttribute(
      'href',
      'https://creativecommons.org/licenses/by-sa/4.0/',
    )
  })
})
