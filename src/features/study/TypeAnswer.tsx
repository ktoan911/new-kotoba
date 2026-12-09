import { useState, type FormEvent } from 'react'
import type { CardKind } from '../../db/types'
import { previewKana } from '../../lib/kana/normalize'
import Button from '../../ui/Button'

export const TYPE_INPUT_ID = 'study-type-input'

interface TypeAnswerProps {
  kind: CardKind
  /** Undefined until the answer is submitted. */
  correct?: boolean
  flipped: boolean
  onSubmit: (text: string) => void
  onFlip: () => void
}

const LABEL: Partial<Record<CardKind, string>> = {
  recognize: 'Gõ nghĩa tiếng Việt',
  kanjiReadings: 'Gõ một cách đọc',
}

/** Type mode (TK §9): Enter checks the answer, the next Enter shows the back. */
export default function TypeAnswer({ kind, correct, flipped, onSubmit, onFlip }: TypeAnswerProps) {
  const [text, setText] = useState('')
  const submitted = correct !== undefined
  const kana = kind === 'recognize' ? '' : previewKana(text)

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (!submitted) onSubmit(text)
    else if (!flipped) onFlip()
  }

  return (
    <form className="type-answer" onSubmit={handleSubmit}>
      <label className="type-answer-label" htmlFor={TYPE_INPUT_ID}>
        {LABEL[kind] ?? 'Gõ cách đọc hoặc chữ Nhật'}
      </label>
      <div className="type-answer-row">
        <input
          id={TYPE_INPUT_ID}
          className="type-answer-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          readOnly={submitted}
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          data-result={submitted ? (correct ? 'right' : 'wrong') : undefined}
        />
        {!flipped && (
          <Button type="submit" variant="primary">
            {submitted ? 'Hiện đáp án' : 'Kiểm tra'}
          </Button>
        )}
      </div>
      {kana && (
        <p className="type-answer-kana" lang="ja">
          {kana}
        </p>
      )}
      <p className={`type-answer-result${correct ? ' is-right' : ''}`} aria-live="polite">
        {submitted ? (correct ? 'Đúng' : 'Sai') : ''}
      </p>
    </form>
  )
}
