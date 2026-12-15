import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import Markdown, { parseBlocks } from './Markdown'

const html = (text: string) => render(<Markdown text={text} />).container.firstElementChild!.innerHTML

describe('Markdown', () => {
  it('draws bold, italic, strike and code instead of showing the marks', () => {
    expect(html('**用意** là *chuẩn bị sẵn*, ~~không~~ dùng `準備`.')).toBe(
      '<p><strong>用意</strong> là <em>chuẩn bị sẵn</em>, <s>không</s> dùng <code>準備</code>.</p>',
    )
    expect(html('__đậm__ và **đậm có *nghiêng***')).toBe('<p><strong>đậm</strong> và <strong>đậm có <em>nghiêng</em></strong></p>')
  })

  it('keeps marks it does not understand as text', () => {
    expect(html('2 * 3 = 6 và ** lẻ')).toBe('<p>2 * 3 = 6 và ** lẻ</p>')
  })

  it('splits paragraphs on blank lines and keeps single line breaks', () => {
    expect(html('Dòng 1\nDòng 2\n\nĐoạn 2')).toBe('<p>Dòng 1<br>Dòng 2</p><p>Đoạn 2</p>')
  })

  it('draws bullet and numbered lists, with one level of nesting', () => {
    const text = '1. **用意** (ようい)\n   - chuẩn bị sẵn đồ\n   - 食事の用意\n2. **準備** (じゅんび)\n\n- a\n* b'
    expect(html(text)).toBe(
      '<ol><li><strong>用意</strong> (ようい)<ul><li>chuẩn bị sẵn đồ</li><li>食事の用意</li></ul></li>' +
        '<li><strong>準備</strong> (じゅんび)</li></ol><ul><li>a</li><li>b</li></ul>',
    )
    expect(html('3. ba\n4. bốn')).toBe('<ol start="3"><li>ba</li><li>bốn</li></ol>')
  })

  it('a list right after a paragraph line starts its own block', () => {
    expect(parseBlocks('Có hai từ:\n- 用意\n- 準備').map((b) => b.t)).toEqual(['p', 'list'])
  })

  it('draws headings as bold lines, rules, quotes and code blocks', () => {
    expect(html('### So sánh\n---\n> 例文です\n```\nconst a = **1**\n```')).toBe(
      '<p class="md-heading"><strong>So sánh</strong></p><hr><blockquote>例文です</blockquote>' +
        '<pre><code>const a = **1**</code></pre>',
    )
  })

  it('draws a table that scrolls on its own', () => {
    expect(html('| Từ | Nghĩa |\n|---|:--:|\n| **用意** | chuẩn bị |\n| 準備 |')).toBe(
      '<div class="md-table"><table><thead><tr><th scope="col">Từ</th><th scope="col">Nghĩa</th></tr></thead>' +
        '<tbody><tr><td><strong>用意</strong></td><td>chuẩn bị</td></tr><tr><td>準備</td><td></td></tr></tbody></table></div>',
    )
  })

  it('links only to http(s), opened in a new tab; never renders HTML from the reply', () => {
    expect(html('[Jisho](https://jisho.org/search/猫) và [x](javascript:alert(1))')).toBe(
      '<p><a href="https://jisho.org/search/猫" target="_blank" rel="noopener noreferrer">Jisho</a> và [x](javascript:alert(1))</p>',
    )
    expect(html('<img src=x onerror=alert(1)> **<b>**')).toBe(
      '<p>&lt;img src=x onerror=alert(1)&gt; <strong>&lt;b&gt;</strong></p>',
    )
  })
})
