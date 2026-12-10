import { useCallback, useMemo, useRef, useState } from 'react'
import { getDb } from '../../db/db'
import { applyImportPlan, importSampleN5, loadPlanContext } from '../../db/importService'
import type { Deck, Note } from '../../db/types'
import { useLiveQuery } from '../../hooks/useLiveQuery'
import { findDeckByPath } from '../../lib/decks'
import { detectFormat } from '../../lib/import/detectFormat'
import { cleanText, normalizeJson } from '../../lib/import/normalizeJson'
import { parseCsv } from '../../lib/import/parseCsv'
import { parseFreeText } from '../../lib/import/parseFreeText'
import {
  planImport,
  type ImportPlan,
  type ImportTarget,
  type OtherDeckPolicy,
  type SameDeckPolicy,
} from '../../lib/import/plan'
import { normalizeReadingField } from '../../lib/import/reading'
import { recomputeStatus, type ImportItem, type ImportSuggestion } from '../../lib/import/types'

/** State and actions of the four-step import (TK §8.6), and the cell edits of the preview table. */

export type WizardStep = 'source' | 'target' | 'preview' | 'done'

export type EditableField = 'word' | 'reading' | 'meaning' | 'hanviet' | 'pos' | 'jlpt' | 'tags'

export type SourceFormat = 'json' | 'csv' | 'freetext'

/** Step 2. Both modes keep their inputs, so switching back and forth loses nothing. */
export interface TargetChoice {
  mode: 'new' | 'existing'
  /** New deck: its name (a path such as "N3 › Bài 5" creates the missing decks) and parent ('' = root). */
  name: string
  parentId: string
  /** Existing deck. */
  deckId: string
}

export type DoneResult =
  | { kind: 'sample'; deckIds: string[] }
  | {
      kind: 'import'
      created: number
      updated: number
      moved: number
      skipped: number
      errors: number
      deckIds: string[]
    }

const JLPT_LEVELS: readonly NonNullable<Note['jlpt']>[] = ['N5', 'N4', 'N3', 'N2', 'N1']

/** What a preview cell shows for an item. */
export function cellValue(item: ImportItem, field: EditableField): string {
  switch (field) {
    case 'reading':
      return item.readingDotted ?? item.reading
    case 'tags':
      return item.tags.join(', ')
    case 'hanviet':
    case 'pos':
    case 'jlpt':
      return item[field] ?? ''
    default:
      return item[field]
  }
}

/** A word's reading through the import rules (§4): romaji → hiragana, kana word reads as itself, dots kept apart. */
function setWordReading(item: ImportItem, input: string): void {
  const { reading, readingDotted } = normalizeReadingField(item.word, input)
  item.reading = reading
  if (readingDotted === undefined) delete item.readingDotted
  else item.readingDotted = readingDotted
}

/** A readings block: the list typed in the cell (`、`, `,`, `/` or spaces) becomes readings, reading and readingDotted. */
function setBlockReadings(item: ImportItem, input: string): void {
  const readings = input
    .split(/[、,/\s]+/)
    .filter((r) => r !== '')
    .map((r) => {
      const { reading, readingDotted } = normalizeReadingField('', r)
      return readingDotted ?? reading
    })
  const dotted = readings.join('、')
  item.readings = readings
  item.reading = dotted.replace(/\./g, '')
  if (dotted.includes('.')) item.readingDotted = dotted
  else delete item.readingDotted
}

/**
 * The item after the user typed `raw` into one cell, re-checked by `recomputeStatus` (TK §8.6). A cleared
 * optional field is removed (never `''`, which an update would write over the stored value). Returns the
 * same item when the cell did not change.
 */
export function editItem(item: ImportItem, field: EditableField, raw: string): ImportItem {
  const value = cleanText(raw)
  if (value === cellValue(item, field)) return item
  const next: ImportItem = { ...item }
  switch (field) {
    case 'word':
      next.word = value
      // A kana-only word with no reading reads as itself.
      if (next.kind === 'word') setWordReading(next, cellValue(next, 'reading'))
      break
    case 'reading':
      if (next.kind === 'kanjiReadings') setBlockReadings(next, value)
      else setWordReading(next, value)
      break
    case 'meaning':
      next.meaning = value
      break
    case 'hanviet':
    case 'pos':
      if (value === '') delete next[field]
      else next[field] = value
      break
    case 'jlpt': {
      const level = JLPT_LEVELS.find((l) => l === value.toUpperCase())
      if (level === undefined) delete next.jlpt
      else next.jlpt = level
      break
    }
    case 'tags':
      next.tags = [
        ...new Set(
          value
            .split(/[,;、]/)
            .map((t) => t.trim())
            .filter((t) => t !== ''),
        ),
      ]
      break
  }
  return recomputeStatus(next)
}

/** Applies every suggestion the item carries, in order. */
function withSuggestionsApplied(item: ImportItem): ImportItem {
  let out = item
  for (const w of item.warnings) if (w.suggestion) out = editItem(out, w.suggestion.field, w.suggestion.value)
  return out
}

export const countSuggestions = (items: ImportItem[]): number =>
  items.reduce((n, it) => n + it.warnings.filter((w) => w.suggestion).length, 0)

function parseSource(text: string, fileName?: string) {
  const format = detectFormat(text, fileName)
  if (format === 'backup') return { format } as const
  const result = format === 'json' ? normalizeJson(text) : format === 'csv' ? parseCsv(text) : parseFreeText(text)
  return { format, result } as const
}

/** Step 2's preselection: `?deck=<id>`, else the file's `deck` (an existing deck of that path, or a new one). */
function defaultTarget(decks: Deck[] | undefined, presetDeckId: string | undefined, fileDeck: string | undefined) {
  const base: TargetChoice = { mode: 'new', name: '', parentId: '', deckId: '' }
  if (presetDeckId !== undefined && decks?.some((x) => x.id === presetDeckId)) {
    return { ...base, mode: 'existing', deckId: presetDeckId } satisfies TargetChoice
  }
  if (fileDeck === undefined) return base
  const found = decks && findDeckByPath(decks, fileDeck)
  return found ? ({ ...base, mode: 'existing', deckId: found.id } satisfies TargetChoice) : { ...base, name: fileDeck }
}

function toImportTarget(t: TargetChoice): ImportTarget {
  if (t.mode === 'existing') return { deckId: t.deckId }
  const name = t.name.trim()
  return { newDeck: t.parentId === '' ? { name } : { name, parentId: t.parentId } }
}

const errorText = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback)

/** Asks the browser to keep the data (TK §6.1); some browsers have no StorageManager. */
function requestPersistentStorage(): void {
  try {
    void navigator.storage?.persist?.()?.catch(() => undefined)
  } catch {
    // Not supported: nothing to do.
  }
}

export function useImportWizard(presetDeckId?: string) {
  const decks = useLiveQuery(() => getDb().decks.toArray(), [])
  const [step, setStep] = useState<WizardStep>('source')
  const [text, setTextState] = useState('')
  /** `paste`: the error belongs to the pasted text, so "Tiếp tục" stays off until it changes. */
  const [sourceError, setSourceError] = useState<{ message: string; paste: boolean }>()
  const [restoreText, setRestoreText] = useState<string>()
  const [format, setFormat] = useState<SourceFormat>('freetext')
  const [items, setItems] = useState<ImportItem[]>([])
  const [fileDeck, setFileDeck] = useState<string>()
  const [chosenTarget, setChosenTarget] = useState<TargetChoice>()
  const [targetError, setTargetError] = useState<string>()
  const [ctx, setCtx] = useState<Awaited<ReturnType<typeof loadPlanContext>>>()
  const [sameDeck, setSameDeck] = useState<SameDeckPolicy>('update')
  const [otherDeck, setOtherDeck] = useState<OtherDeckPolicy>('keep')
  const [busy, setBusy] = useState(false)
  const [writeError, setWriteError] = useState<string>()
  const [result, setResult] = useState<DoneResult>()
  const persistAsked = useRef(false)

  const target = chosenTarget ?? defaultTarget(decks, presetDeckId, fileDeck)
  const { mode, name, parentId, deckId } = target
  const importTarget = useMemo(
    () => toImportTarget({ mode, name, parentId, deckId }),
    [mode, name, parentId, deckId],
  )

  // Only step 3 shows or writes the plan; elsewhere typing a deck name must not re-plan every item.
  const planning = step === 'preview' && ctx !== undefined
  const plan: ImportPlan | undefined = useMemo(
    () => (planning ? planImport(items, { ...ctx, target: importTarget, sameDeck, otherDeck }) : undefined),
    [planning, ctx, items, importTarget, sameDeck, otherDeck],
  )

  /** After the first successful write the app has data worth keeping (TK §6.1). */
  const askPersistOnce = () => {
    if (persistAsked.current) return
    persistAsked.current = true
    requestPersistentStorage()
  }

  const afterWrite = (done: DoneResult) => {
    askPersistOnce()
    setResult(done)
    setStep('done')
  }

  const setText = (value: string) => {
    setTextState(value)
    setSourceError(undefined)
  }

  /** Step 1 → 2: parse the pasted text or a file's content; a backup file goes to the restore dialog. */
  const submitSource = (source: string, fileName?: string) => {
    const parsed = parseSource(source, fileName)
    const paste = fileName === undefined
    if (parsed.format === 'backup') {
      setSourceError(undefined)
      setRestoreText(source)
      return
    }
    const { result: res } = parsed
    if (res.fatal !== undefined) {
      setSourceError({ message: res.fatal, paste })
      return
    }
    if (res.items.length === 0) {
      setSourceError({ message: 'Không tìm thấy từ nào để nhập. Mỗi dòng một từ, ví dụ: 水,みず nước', paste })
      return
    }
    setSourceError(undefined)
    setFormat(parsed.format)
    setItems(res.items)
    setFileDeck(res.fileDeck)
    setTargetError(undefined)
    setStep('target')
  }

  const failSource = (message: string) => setSourceError({ message, paste: false })

  const importSample = async () => {
    setBusy(true)
    try {
      afterWrite({ kind: 'sample', deckIds: [await importSampleN5(getDb())] })
    } catch {
      failSource('Không thêm được bộ mẫu N5. Hãy thử lại.')
    } finally {
      setBusy(false)
    }
  }

  const changeTarget = (patch: Partial<TargetChoice>) => {
    setChosenTarget({ ...target, ...patch })
    setTargetError(undefined)
  }

  /** Step 2 → 3: checks the choice and reads the decks and words the plan compares against. */
  const submitTarget = async () => {
    if (mode === 'new' && name.trim() === '') {
      setTargetError('Hãy nhập tên tập mới.')
      return
    }
    if (mode === 'existing' && !decks?.some((x) => x.id === deckId)) {
      setTargetError('Hãy chọn một tập.')
      return
    }
    setBusy(true)
    try {
      setCtx(await loadPlanContext(getDb()))
      setWriteError(undefined)
      setStep('preview')
    } catch {
      setTargetError('Không đọc được dữ liệu hiện có. Hãy thử lại.')
    } finally {
      setBusy(false)
    }
  }

  const editCell = useCallback((pos: number, field: EditableField, value: string) => {
    setItems((prev) => {
      const current = prev[pos]
      const next = current && editItem(current, field, value)
      if (!next || next === current) return prev
      const copy = prev.slice()
      copy[pos] = next
      return copy
    })
  }, [])

  const applySuggestion = useCallback(
    (pos: number, s: ImportSuggestion) => editCell(pos, s.field, s.value),
    [editCell],
  )

  const applyAllSuggestions = () => setItems((prev) => prev.map(withSuggestionsApplied))

  /** Step 3 → 4: writes the plan in one transaction; error items are never in it. */
  const confirm = async () => {
    if (!plan) return
    setBusy(true)
    setWriteError(undefined)
    try {
      const r = await applyImportPlan(getDb(), plan)
      // The chosen deck first, so "Xem trong Kho từ" opens it.
      const deckIds = mode === 'existing' ? [deckId, ...r.deckIds.filter((x) => x !== deckId)] : r.deckIds
      afterWrite({
        kind: 'import',
        created: r.created,
        updated: r.updated,
        moved: r.moved,
        skipped: plan.skipped.length,
        errors: plan.errors.length,
        deckIds,
      })
    } catch (e) {
      setWriteError(errorText(e, 'Không ghi được, chưa ghi gì cả. Hãy thử lại.'))
    } finally {
      setBusy(false)
    }
  }

  return {
    step,
    goTo: setStep,
    decks,
    busy,
    // Step 1
    text,
    setText,
    sourceError,
    submitSource,
    failSource,
    importSample,
    restoreText,
    closeRestore: () => setRestoreText(undefined),
    /** A backup replaced all data. */
    restored: askPersistOnce,
    // Step 2
    format,
    items,
    target,
    changeTarget,
    targetError,
    submitTarget,
    // Step 3
    plan,
    sameDeck,
    setSameDeck,
    otherDeck,
    setOtherDeck,
    editCell,
    applySuggestion,
    applyAllSuggestions,
    writeError,
    confirm,
    // Step 4
    result,
  }
}

export type ImportWizard = ReturnType<typeof useImportWizard>
