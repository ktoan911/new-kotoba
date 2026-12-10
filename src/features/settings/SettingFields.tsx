import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { getDb } from '../../db/db'
import { saveSettings, type SettingsPatch } from '../../db/settings'
import { toast } from '../../ui/toast-store'

/** Debounce for typed values and sliders: one write after the user pauses. */
const SAVE_DELAY_MS = 400

export type Parsed<T> = { value: T } | { error: string }

/** Saves part of the settings; a failure becomes a Vietnamese toast (the old value stays). */
export function saveSetting(patch: SettingsPatch): Promise<void> {
  return saveSettings(getDb(), patch).then(
    () => undefined,
    () => {
      toast.show({ message: 'Không lưu được cài đặt. Hãy thử lại.' })
    },
  )
}

interface DraftOptions<T> {
  /** The saved value (from the live settings). */
  value: T
  toText: (v: T) => string
  parse: (text: string) => Parsed<T>
  save: (v: T) => Promise<void>
}

/**
 * A typed field that saves itself: the text is kept as typed, an invalid text shows its error and is
 * never saved, a valid one is saved after a pause (or at once on blur and on leaving the page). When the
 * saved value changes from elsewhere (restore, wipe), the text follows it; the echo of this field's own
 * write does not reset what the user is still typing.
 */
export function useDraftField<T>({ value, toText, parse, save }: DraftOptions<T>) {
  const valueText = toText(value)
  const [text, setText] = useState(valueText)
  const [error, setError] = useState<string>()
  const [seen, setSeen] = useState(valueText)
  const [written, setWritten] = useState<string>()
  if (valueText !== seen) {
    setSeen(valueText)
    if (valueText === written) {
      // The echo of this field's own write: keep what is being typed, and forget the write, so a later
      // change back to this same value (e.g. restore after a wipe) is followed again.
      setWritten(undefined)
    } else {
      setText(valueText)
      setError(undefined)
    }
  }

  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const pending = useRef<(() => void) | undefined>(undefined)

  const flush = useCallback(() => {
    clearTimeout(timer.current)
    const job = pending.current
    pending.current = undefined
    job?.()
  }, [])
  useEffect(() => flush, [flush])

  const change = (next: string) => {
    setText(next)
    clearTimeout(timer.current)
    const parsed = parse(next)
    if ('error' in parsed) {
      pending.current = undefined
      setError(parsed.error)
      return
    }
    setError(undefined)
    pending.current = () => {
      setWritten(toText(parsed.value))
      void save(parsed.value)
    }
    timer.current = setTimeout(flush, SAVE_DELAY_MS)
  }

  return { text, error, change, flush }
}

interface FieldShellProps {
  id: string
  label: string
  hint?: ReactNode
  error?: string
  children: ReactNode
  /** Shown next to the label, e.g. the slider's current value. */
  aside?: ReactNode
}

function FieldShell({ id, label, hint, error, children, aside }: FieldShellProps) {
  return (
    <div className="field">
      <div className="settings-label-row">
        <label className="field-label" htmlFor={id}>
          {label}
        </label>
        {aside}
      </div>
      {children}
      {hint && (
        <p className="field-hint" id={`${id}-hint`}>
          {hint}
        </p>
      )}
      {error && (
        <p className="form-error" id={`${id}-error`} role="alert">
          {error}
        </p>
      )}
    </div>
  )
}

const describedBy = (id: string, hint: unknown, error: unknown) =>
  [hint ? `${id}-hint` : '', error ? `${id}-error` : ''].filter(Boolean).join(' ') || undefined

type NumberKey = 'newPerDay' | 'maxReviewsPerDay' | 'maximumInterval' | 'minDailyGoal'

interface NumberFieldProps {
  field: NumberKey
  label: string
  value: number
  min: number
  max: number
  hint?: ReactNode
}

export function parseWhole(text: string, min: number, max: number): Parsed<number> {
  const t = text.trim()
  const n = Number(t)
  if (!/^\d+$/.test(t) || n < min || n > max) return { error: `Nhập số nguyên từ ${min} đến ${max}` }
  return { value: n }
}

export function NumberField({ field, label, value, min, max, hint }: NumberFieldProps) {
  const id = useId()
  const { text, error, change, flush } = useDraftField({
    value,
    toText: String,
    parse: (t) => parseWhole(t, min, max),
    save: (v) => saveSetting({ [field]: v }),
  })
  return (
    <FieldShell id={id} label={label} hint={hint} error={error}>
      <input
        id={id}
        className="input input-short"
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        step={1}
        value={text}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, hint, error)}
        onChange={(e) => change(e.target.value)}
        onBlur={flush}
      />
    </FieldShell>
  )
}

const STEP_RE = /^\d+[mhd]$/

/** "1m 10m" → ['1m', '10m']; every token must be a whole number > 0 followed by m, h or d. */
export function parseSteps(text: string): Parsed<string[]> {
  const tokens = text.trim().split(/[\s,]+/).filter(Boolean)
  const ok = tokens.length > 0 && tokens.every((t) => STEP_RE.test(t) && parseInt(t, 10) > 0)
  return ok ? { value: tokens } : { error: 'Bước học không hợp lệ' }
}

interface StepsFieldProps {
  field: 'learningSteps' | 'relearningSteps'
  label: string
  value: string[]
}

export function StepsField({ field, label, value }: StepsFieldProps) {
  const id = useId()
  const hint = 'Cách nhau bằng dấu cách, ví dụ 1m 10m (m = phút, h = giờ, d = ngày).'
  const { text, error, change, flush } = useDraftField({
    value,
    toText: (v) => v.join(' '),
    parse: parseSteps,
    save: (v) => saveSetting({ [field]: v }),
  })
  return (
    <FieldShell id={id} label={label} hint={hint} error={error}>
      <input
        id={id}
        className="input input-short"
        type="text"
        autoComplete="off"
        spellCheck={false}
        value={text}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, hint, error)}
        onChange={(e) => change(e.target.value)}
        onBlur={flush}
      />
    </FieldShell>
  )
}

interface RangeFieldProps {
  field: 'desiredRetention' | 'speechRate'
  label: string
  value: number
  min: number
  max: number
  step: number
  /** Decimals shown and saved. */
  digits: number
  suffix?: string
  hint?: ReactNode
}

export function RangeField({ field, label, value, min, max, step, digits, suffix = '', hint }: RangeFieldProps) {
  const id = useId()
  const { text, change, flush } = useDraftField({
    value,
    toText: (v) => v.toFixed(digits),
    parse: (t) => ({ value: Number(Number(t).toFixed(digits)) }),
    save: (v) => saveSetting({ [field]: v }),
  })
  return (
    <FieldShell
      id={id}
      label={label}
      hint={hint}
      aside={<output htmlFor={id} className="settings-value">{`${text.replace('.', ',')}${suffix}`}</output>}
    >
      <input
        id={id}
        className="settings-range"
        type="range"
        min={min}
        max={max}
        step={step}
        value={text}
        aria-describedby={describedBy(id, hint, undefined)}
        onChange={(e) => change(e.target.value)}
        onBlur={flush}
      />
    </FieldShell>
  )
}
