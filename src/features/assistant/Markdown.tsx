import { Fragment, type ReactNode } from 'react'

/**
 * The Trợ lý's answers in the light Markdown models write: paragraphs, **bold**, *italic*, ~~strike~~,
 * `code`, code blocks, headings, bullet and numbered lists (one level of nesting), quotes, rules, tables
 * and http(s) links. Built as React elements, never as HTML, so nothing in a reply can run or inject
 * markup; anything not understood stays as plain text.
 */

type ListItem = { text: string; sub: string[] }
type Block =
  | { t: 'p'; text: string }
  | { t: 'h'; text: string }
  | { t: 'list'; ordered: boolean; start: number; items: ListItem[] }
  | { t: 'quote'; text: string }
  | { t: 'code'; text: string }
  | { t: 'hr' }
  | { t: 'table'; head: string[]; rows: string[][] }

const FENCE = /^\s*(```|~~~)/
const HEADING = /^\s{0,3}#{1,6}\s+(.*?)\s*#*\s*$/
const RULE = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/
const BULLET = /^(\s*)[-*+•]\s+(.*)$/
const NUMBERED = /^(\s*)(\d{1,3})[.)]\s+(.*)$/
const QUOTE = /^\s{0,3}>\s?(.*)$/
const TABLE_SEP = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/

const isRow = (line: string) => line.includes('|') && line.trim().length > 1
const cells = (line: string) =>
  line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim())

/** Splits the text into blocks, line by line. */
export function parseBlocks(src: string): Block[] {
  const lines = src.replace(/\r\n?/g, '\n').split('\n')
  const blocks: Block[] = []
  let i = 0
  const startsBlock = (line: string, next?: string) =>
    FENCE.test(line) ||
    HEADING.test(line) ||
    RULE.test(line) ||
    BULLET.test(line) ||
    NUMBERED.test(line) ||
    QUOTE.test(line) ||
    (isRow(line) && next !== undefined && TABLE_SEP.test(next))

  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim()) {
      i++
      continue
    }
    if (FENCE.test(line)) {
      const fence = line.trim().slice(0, 3)
      const body: string[] = []
      i++
      while (i < lines.length && !lines[i].trim().startsWith(fence)) body.push(lines[i++])
      i++ // the closing fence (or the end)
      blocks.push({ t: 'code', text: body.join('\n') })
      continue
    }
    const heading = HEADING.exec(line)
    if (heading) {
      blocks.push({ t: 'h', text: heading[1] })
      i++
      continue
    }
    if (RULE.test(line)) {
      blocks.push({ t: 'hr' })
      i++
      continue
    }
    if (isRow(line) && i + 1 < lines.length && TABLE_SEP.test(lines[i + 1])) {
      const head = cells(line)
      const rows: string[][] = []
      i += 2
      while (i < lines.length && isRow(lines[i])) rows.push(cells(lines[i++]))
      blocks.push({ t: 'table', head, rows })
      continue
    }
    if (QUOTE.test(line)) {
      const body: string[] = []
      while (i < lines.length && QUOTE.test(lines[i])) body.push(QUOTE.exec(lines[i++])![1])
      blocks.push({ t: 'quote', text: body.join('\n') })
      continue
    }
    const bullet = BULLET.exec(line)
    const numbered = bullet ? null : NUMBERED.exec(line)
    if (bullet || numbered) {
      const ordered = !bullet
      const indent = (bullet ?? numbered)![1].length
      const items: ListItem[] = []
      while (i < lines.length) {
        const l = lines[i]
        if (!l.trim()) {
          // A blank line ends the list unless the next line carries on with another item.
          const next = lines[i + 1]
          if (next !== undefined && (ordered ? NUMBERED : BULLET).test(next)) {
            i++
            continue
          }
          break
        }
        const b = BULLET.exec(l)
        const n = NUMBERED.exec(l)
        const m = b ?? n
        if (m && m[1].length > indent && items.length) {
          items[items.length - 1].sub.push(b ? b[2] : n![3])
        } else if (m && (ordered ? n : b) && m[1].length <= indent + 1) {
          items.push({ text: b ? b[2] : n![3], sub: [] })
        } else if (!m && /^\s+\S/.test(l) && items.length) {
          const last = items[items.length - 1]
          last.text += `\n${l.trim()}`
        } else {
          break
        }
        i++
      }
      blocks.push({ t: 'list', ordered, start: numbered ? Number(numbered[2]) : 1, items })
      continue
    }
    const body = [line]
    i++
    while (i < lines.length && lines[i].trim() && !startsBlock(lines[i], lines[i + 1])) body.push(lines[i++])
    blocks.push({ t: 'p', text: body.join('\n') })
  }
  return blocks
}

// code | **bold** | __bold__ | ~~strike~~ | *italic* | [text](http…). A closing ** or __ is the last of a run
// ("**bold *italic***" closes after the italic).
const INLINE =
  /(`[^`\n]+`)|(\*\*(?=\S)[^\n]*?\S\*\*(?!\*))|(__(?=\S)[^\n]*?\S__(?!_))|(~~(?=\S)[^\n]*?\S~~)|(\*[^\s*](?:[^*\n]*[^\s*])?\*)|(\[[^\]\n]+\]\(https?:\/\/[^\s)]+\))/g
const LINK = /^\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)$/

/** Inline marks inside one block; single newlines become line breaks. */
export function inline(text: string, keyPrefix = 'i'): ReactNode[] {
  const out: ReactNode[] = []
  let last = 0
  let n = 0
  const plain = (s: string) => {
    const parts = s.split('\n')
    parts.forEach((part, j) => {
      if (j > 0) out.push(<br key={`${keyPrefix}-br${n++}`} />)
      if (part) out.push(part)
    })
  }
  for (const m of text.matchAll(INLINE)) {
    const at = m.index ?? 0
    if (at > last) plain(text.slice(last, at))
    const tok = m[0]
    const key = `${keyPrefix}-${n++}`
    if (m[1]) out.push(<code key={key}>{tok.slice(1, -1)}</code>)
    else if (m[2] || m[3]) out.push(<strong key={key}>{inline(tok.slice(2, -2), key)}</strong>)
    else if (m[4]) out.push(<s key={key}>{inline(tok.slice(2, -2), key)}</s>)
    else if (m[5]) out.push(<em key={key}>{inline(tok.slice(1, -1), key)}</em>)
    else {
      const link = LINK.exec(tok)!
      out.push(
        <a key={key} href={link[2]} target="_blank" rel="noopener noreferrer">
          {inline(link[1], key)}
        </a>,
      )
    }
    last = at + tok.length
  }
  if (last < text.length) plain(text.slice(last))
  return out
}

function renderBlock(b: Block, k: number): ReactNode {
  const key = `b${k}`
  switch (b.t) {
    case 'p':
      return <p key={key}>{inline(b.text, key)}</p>
    case 'h':
      return (
        <p key={key} className="md-heading">
          <strong>{inline(b.text, key)}</strong>
        </p>
      )
    case 'hr':
      return <hr key={key} />
    case 'code':
      return (
        <pre key={key}>
          <code>{b.text}</code>
        </pre>
      )
    case 'quote':
      return <blockquote key={key}>{inline(b.text, key)}</blockquote>
    case 'table':
      return (
        <div key={key} className="md-table">
          <table>
            <thead>
              <tr>
                {b.head.map((c, j) => (
                  <th key={j} scope="col">
                    {inline(c, `${key}h${j}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {b.rows.map((row, r) => (
                <tr key={r}>
                  {b.head.map((_, j) => (
                    <td key={j}>{inline(row[j] ?? '', `${key}r${r}c${j}`)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
    case 'list': {
      const items = b.items.map((it, j) => (
        <li key={j}>
          {inline(it.text, `${key}l${j}`)}
          {it.sub.length > 0 && (
            <ul>
              {it.sub.map((s, q) => (
                <li key={q}>{inline(s, `${key}l${j}s${q}`)}</li>
              ))}
            </ul>
          )}
        </li>
      ))
      return b.ordered ? (
        <ol key={key} start={b.start === 1 ? undefined : b.start}>
          {items}
        </ol>
      ) : (
        <ul key={key}>{items}</ul>
      )
    }
  }
}

export default function Markdown({ text, className }: { text: string; className?: string }) {
  return (
    <div className={className ? `md ${className}` : 'md'}>
      {parseBlocks(text).map((b, k) => (
        <Fragment key={k}>{renderBlock(b, k)}</Fragment>
      ))}
    </div>
  )
}
