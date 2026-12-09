interface CharGridProps {
  text: string
  size: 'lg' | 'md'
}

/** Japanese text on genkō yōshi: one square per character, with faint cross guides. */
export default function CharGrid({ text, size }: CharGridProps) {
  // Array.from splits by code point, so characters outside the BMP (𠮟) stay whole.
  const chars = Array.from(text)
  return (
    <span className={`char-grid char-grid-${size}`} lang="ja">
      {chars.map((ch, i) => (
        <span key={i} className="char-cell">
          {ch}
        </span>
      ))}
    </span>
  )
}
