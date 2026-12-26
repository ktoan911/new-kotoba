import { useEffect, useRef, useState } from 'react'
import { runTask } from '../../../ai/client'
import type { TaskSpec } from '../../../ai/tasks'
import { errorMessage } from '../../../ai/types'
import { LEVELS, type JlptLevel } from '../../../ai/kaiwaScenarios'
import { useHasVoice } from '../../../hooks/useHasVoice'
import { getDb } from '../../../db/db'
import { getMeta, setMeta } from '../../../db/settings'
import { useLiveQuery, useSettings } from '../../../hooks/useLiveQuery'
import { speak } from '../../../lib/speech'
import Button from '../../../ui/Button'
import Icon from '../../../ui/icons'

/** Speaks a Japanese line, when the device has a voice for it. */
export function useSay(): ((text: string) => void) | undefined {
  const settings = useSettings()
  const hasVoice = useHasVoice('ja-JP')
  return hasVoice && settings ? (text: string) => speak(text, 'ja-JP', settings.speechRate) : undefined
}

const isLevel = (v: unknown): v is JlptLevel => typeof v === 'string' && (LEVELS as readonly string[]).includes(v)

/** The learner's JLPT level for Luyện giao tiếp (shared by Nhập vai and Đặt câu), kept with the account. */
export function useKaiwaLevel(): [JlptLevel, (l: JlptLevel) => void] {
  const stored = useLiveQuery(() => getMeta<string>(getDb(), 'kaiwaLevel'), [])
  const [picked, setPicked] = useState<JlptLevel>()
  const level = picked ?? (isLevel(stored) ? stored : 'N3')
  const set = (l: JlptLevel) => {
    setPicked(l)
    void setMeta(getDb(), 'kaiwaLevel', l).catch(() => {})
  }
  return [level, set]
}

/**
 * One AI request at a time: `busy`, an error line, Dừng, and a reply applied only if it was not stopped.
 * Leaving the screen drops a request in flight.
 */
export function useAiRequest() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const ctrl = useRef<AbortController>(undefined)
  useEffect(() => () => ctrl.current?.abort(), [])

  const run = async <T,>(task: () => TaskSpec<T>, apply: (result: T) => void): Promise<void> => {
    let spec: TaskSpec<T>
    try {
      spec = task()
    } catch (e) {
      setError(errorMessage(e))
      return
    }
    const c = new AbortController()
    ctrl.current = c
    setBusy(true)
    setError(undefined)
    try {
      const result = await runTask(spec, { signal: c.signal })
      if (!c.signal.aborted) apply(result)
    } catch (e) {
      if (!c.signal.aborted) setError(errorMessage(e))
    } finally {
      if (ctrl.current === c) {
        ctrl.current = undefined
        setBusy(false)
      }
    }
  }

  const stop = () => {
    ctrl.current?.abort()
    ctrl.current = undefined
    setBusy(false)
  }

  return { busy, error, setError, run, stop }
}

export function ErrorLine({ error }: { error?: string }) {
  return error ? (
    <p className="form-error" role="alert">
      {error}
    </p>
  ) : null
}

export function BusyLine({ label, onStop }: { label: string; onStop: () => void }) {
  return (
    <div className="practice-actions">
      <span className="practice-busy" role="status">
        {label}
      </span>
      <Button onClick={onStop}>Dừng</Button>
    </div>
  )
}

/** A "Nghe" button for a Japanese line, when the device can speak it. */
export function SayButton({ text, say, label = 'Nghe' }: { text: string; say?: (t: string) => void; label?: string }) {
  if (!say) return null
  return (
    <Button variant="ghost" className="bubble-btn" onClick={() => say(text)}>
      <Icon name="speaker" />
      {label}
    </Button>
  )
}

export const codePoints = (s: string) => [...s].length
