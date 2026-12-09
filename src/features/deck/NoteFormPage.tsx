import { useEffect, useId, useRef, useState, type ClipboardEvent, type FormEvent } from 'react'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { getDb } from '../../db/db'
import { addNote, getNoteDetail, moveNotes, updateNote, type NoteInput } from '../../db/notes'
import type { Card, CardKind, Note, ReviewLog } from '../../db/types'
import { useLiveQuery, useSettings } from '../../hooks/useLiveQuery'
import { resizeImageToDataUrl } from '../../lib/image'
import { READINGS_MEANING_PREFIX } from '../../lib/import/plan'
import { normalizeReadingField } from '../../lib/import/reading'
import { noteStatus } from '../../lib/stats'
import Button, { LinkButton } from '../../ui/Button'
import EmptyState from '../../ui/EmptyState'
import { toast } from '../../ui/toast-store'
import CardBack from '../study/CardBack'
import CardFront from '../study/CardFront'
import { parseTags } from './BulkBar'
import { deckOptions, type DeckOption } from './deckActions'
import { formatDateTime, formatDecimal } from './format'
import { STATUS_LABELS } from './NoteFilters'
import '../study/study.css'
import './deck.css'

/** Add and edit a word (TK §9 "Kho từ" form): every Note field, card preview, cards and review history. */

const JLPT_LEVELS = ['N5', 'N4', 'N3', 'N2', 'N1'] as const
type Jlpt = (typeof JLPT_LEVELS)[number]

const KIND_LABELS: Record<CardKind, string> = {
  recognize: 'Nhật → Việt',
  recall: 'Việt → Nhật',
  reading: 'Đọc chữ Hán',
  cloze: 'Điền vào câu',
  listen: 'Nghe',
  kanjiReadings: 'Cách đọc chữ Hán',
}

const RATING_LABELS: Record<ReviewLog['rating'], string> = { 1: 'Quên', 2: 'Khó', 3: 'Nhớ', 4: 'Dễ' }

interface ExampleRow {
  key: string
  jp: string
  reading: string
  vi: string
}

interface FormState {
  deckId: string
  word: string
  /** As typed: one reading (a word) or readings joined by 、 (a readings block); dots mark okurigana. */
  reading: string
  meaning: string
  hanviet: string
  pos: string
  jlpt: Jlpt | ''
  tags: string
  examples: ExampleRow[]
  mnemonic: string
  soundAlike: string
  image?: string
  pitch: string
}

type FieldKey = 'word' | 'reading' | 'meaning' | 'examples' | 'pitch'
type Errors = Partial<Record<FieldKey, string>>
/** Order of the fields on the page, to focus the first invalid one. */
const FIELD_ORDER: FieldKey[] = ['word', 'reading', 'meaning', 'examples', 'pitch']

let exampleKey = 0
const nextExampleKey = () => `ex${++exampleKey}`

function initialState(note: Note | undefined, deckId: string): FormState {
  return {
    deckId,
    word: note?.word ?? '',
    reading: note ? (note.readingDotted ?? note.reading) : '',
    meaning: note?.meaning ?? '',
    hanviet: note?.hanviet ?? '',
    pos: note?.pos ?? '',
    jlpt: note?.jlpt ?? '',
    tags: note?.tags.join(', ') ?? '',
    examples: (note?.examples ?? []).map((e) => ({ key: nextExampleKey(), jp: e.jp, reading: e.reading ?? '', vi: e.vi ?? '' })),
    mnemonic: note?.mnemonic ?? '',
    soundAlike: note?.soundAlike ?? '',
    image: note?.image,
    pitch: note?.pitch?.join(', ') ?? '',
  }
}

const undotted = (s: string) => s.replace(/\./g, '')
const optional = (s: string) => s.trim() || undefined
const exampleHasContent = (e: ExampleRow) => e.jp.trim() !== '' || e.reading.trim() !== '' || e.vi.trim() !== ''
const blockReadings = (s: string) =>
  s
    .split(/[、,，]/)
    .map((r) => r.trim())
    .filter((r) => r !== '')

/** `"0, 2"` → `[0, 2]`; `undefined` when empty; `null` when not a list of whole numbers. */
function parsePitch(s: string): number[] | undefined | null {
  const parts = s.split(/[,、\s]+/).filter((p) => p !== '')
  if (parts.length === 0) return undefined
  return parts.every((p) => /^\d{1,2}$/.test(p)) ? parts.map(Number) : null
}

/**
 * Reading fields. A word follows import's rules (`normalizeReadingField`: romaji → hiragana, a kana-only word
 * reads as itself, dotted kana → `readingDotted`), so the form and import agree on the `word + reading` key.
 * A readings block keeps its dotted list in `readingDotted` and rewrites its meaning, which is always
 * "Cách đọc: " + the readings (as import writes it). No dots clears `readingDotted`, which would otherwise win.
 */
function readingFields(
  word: string,
  text: string,
  block: boolean,
): Pick<NoteInput, 'reading' | 'readingDotted'> & { meaning?: string } {
  if (!block) {
    const { reading, readingDotted } = normalizeReadingField(word, text.trim())
    return { reading, readingDotted }
  }
  const dotted = blockReadings(text).join('、')
  return {
    reading: undotted(dotted),
    readingDotted: dotted.includes('.') ? dotted : undefined,
    meaning: READINGS_MEANING_PREFIX + dotted,
  }
}

function validate(f: FormState, block: boolean): Errors {
  const errors: Errors = {}
  if (f.word.trim() === '') errors.word = 'Hãy nhập từ.'
  if (block && blockReadings(f.reading).length === 0) errors.reading = 'Hãy nhập ít nhất một cách đọc.'
  if (!block && f.meaning.trim() === '') errors.meaning = 'Hãy nhập nghĩa.'
  const missing = f.examples.findIndex((e) => exampleHasContent(e) && e.jp.trim() === '')
  if (missing >= 0) errors.examples = `Ví dụ ${missing + 1} cần có câu tiếng Nhật.`
  if (parsePitch(f.pitch) === null) errors.pitch = 'Cao độ là các số nguyên, ngăn bằng dấu phẩy, ví dụ 0 hoặc 1, 2.'
  return errors
}

/** Every Note field from the form; an emptied optional field is `undefined`, so an update clears it. */
function toInput(f: FormState, block: boolean): NoteInput {
  return {
    word: f.word.trim(),
    meaning: f.meaning.trim(),
    ...readingFields(f.word.trim(), f.reading, block),
    hanviet: optional(f.hanviet),
    pos: optional(f.pos),
    jlpt: f.jlpt || undefined,
    tags: parseTags(f.tags),
    examples: f.examples.filter(exampleHasContent).map((e) => {
      const ex: Note['examples'][number] = { jp: e.jp.trim() }
      if (e.reading.trim()) ex.reading = e.reading.trim()
      if (e.vi.trim()) ex.vi = e.vi.trim()
      return ex
    }),
    mnemonic: optional(f.mnemonic),
    soundAlike: optional(f.soundAlike),
    image: f.image,
    pitch: parsePitch(f.pitch) ?? undefined,
  }
}

/** A new note stores only the fields that have a value. */
function withoutEmpty(input: NoteInput): NoteInput {
  return Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined)) as NoteInput
}

const loadDeckOptions = () =>
  getDb()
    .decks.toArray()
    .then((decks) => deckOptions(decks))

/** `null` when the note does not exist (any more). */
const loadDetail = (id: string) => getNoteDetail(getDb(), id).catch(() => null)

export default function NoteFormPage() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const decks = useLiveQuery(loadDeckOptions, [])
  const detail = useLiveQuery(() => (id === undefined ? Promise.resolve(null) : loadDetail(id)), [id])
  const title = id === undefined ? 'Thêm từ' : 'Sửa từ'

  let body
  if (decks === undefined || detail === undefined) {
    body = (
      <p className="loading" role="status">
        Đang tải…
      </p>
    )
  } else if (id !== undefined && detail === null) {
    body = (
      <EmptyState
        title="Không tìm thấy từ này"
        body={<p>Từ này có thể đã bị xóa.</p>}
        actions={<LinkButton to="/decks">Về Kho từ</LinkButton>}
      />
    )
  } else if (decks.length === 0) {
    body = (
      <EmptyState
        title="Chưa có tập nào"
        body={<p>Hãy tạo một tập trong Kho từ trước khi thêm từ.</p>}
        actions={<LinkButton to="/decks">Mở Kho từ</LinkButton>}
      />
    )
  } else {
    const wanted = params.get('deck')
    const deckId = detail?.note.deckId ?? (decks.some((x) => x.id === wanted) ? wanted! : decks[0].id)
    body = (
      <>
        <NoteForm
          key={id ?? 'new'}
          note={detail?.note}
          readingsBlock={detail?.cards.some((c) => c.kind === 'kanjiReadings') ?? false}
          decks={decks}
          initialDeckId={deckId}
          focusMnemonic={params.get('focus') === 'mnemonic'}
        />
        {detail && <CardsAndHistory cards={detail.cards} logs={detail.logs} />}
      </>
    )
  }

  return (
    <div className="page note-page">
      <h1 className="page-title">{title}</h1>
      {body}
    </div>
  )
}

interface NoteFormProps {
  note?: Note
  /** A readings block (it has a `kanjiReadings` card): readings instead of a meaning. */
  readingsBlock: boolean
  decks: DeckOption[]
  initialDeckId: string
  /** `?focus=mnemonic`, from "Viết mẹo nhớ" on a leech card. */
  focusMnemonic: boolean
}

function NoteForm({ note, readingsBlock, decks, initialDeckId, focusMnemonic }: NoteFormProps) {
  const uid = useId()
  const navigate = useNavigate()
  const location = useLocation()
  const settings = useSettings()
  const mnemonicRef = useRef<HTMLTextAreaElement>(null)
  const [form, setForm] = useState(() => initialState(note, initialDeckId))
  const [errors, setErrors] = useState<Errors>({})
  const [busy, setBusy] = useState(false)
  const fieldId = (key: string) => `${uid}-${key}`
  const set = (patch: Partial<FormState>) => setForm((f) => ({ ...f, ...patch }))
  const setExample = (key: string, patch: Partial<ExampleRow>) =>
    setForm((f) => ({ ...f, examples: f.examples.map((e) => (e.key === key ? { ...e, ...patch } : e)) }))

  useEffect(() => {
    if (!focusMnemonic) return
    const field = mnemonicRef.current
    field?.focus()
    field?.scrollIntoView?.({ block: 'center' })
  }, [focusMnemonic])

  const takeImage = async (file: Blob) => {
    try {
      set({ image: await resizeImageToDataUrl(file) })
    } catch {
      toast.show({ message: 'Không đọc được ảnh này. Hãy thử ảnh khác.' })
    }
  }

  const onPaste = (e: ClipboardEvent<HTMLFormElement>) => {
    const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/'))
    if (!file) return
    e.preventDefault()
    void takeImage(file)
  }

  const leave = (deckId: string) => {
    // Back to where the learner came from (study card, deck table); a direct link opens the deck.
    if (location.key !== 'default') navigate(-1)
    else navigate(`/decks/${deckId}`)
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const found = validate(form, readingsBlock)
    setErrors(found)
    const first = FIELD_ORDER.find((k) => found[k])
    if (first) {
      document.getElementById(fieldId(first))?.focus()
      return
    }
    setBusy(true)
    const d = getDb()
    const input = toInput(form, readingsBlock)
    try {
      if (!note) {
        await addNote(d, form.deckId, withoutEmpty(input))
        toast.show({ message: `Đã thêm từ ${input.word}` })
        navigate(`/decks/${form.deckId}`)
        return
      }
      await d.transaction('rw', d.notes, d.cards, d.kanjiNotes, async () => {
        await updateNote(d, note.id, input)
        if (form.deckId !== note.deckId) await moveNotes(d, [note.id], form.deckId)
      })
      toast.show({ message: `Đã lưu từ ${input.word}` })
      leave(form.deckId)
    } catch {
      toast.show({ message: 'Không lưu được từ. Hãy thử lại.' })
      setBusy(false)
    }
  }

  const errorProps = (key: FieldKey) =>
    errors[key] ? { 'aria-invalid': true, 'aria-describedby': fieldId(`${key}-error`) } : {}
  const fieldError = (key: FieldKey) =>
    errors[key] && (
      <p id={fieldId(`${key}-error`)} className="form-error">
        {errors[key]}
      </p>
    )

  const previewNote: Note = {
    ...(note ?? { id: '', deckId: form.deckId, createdAt: 0, updatedAt: 0 }),
    ...withoutEmpty(toInput(form, readingsBlock)),
  }
  const previewCard: Card = {
    id: 'preview',
    noteId: previewNote.id,
    kind: readingsBlock ? 'kanjiReadings' : 'recognize',
    fsrs: { due: 0, stability: 0, difficulty: 0, scheduled_days: 0, learning_steps: 0, reps: 1, lapses: 0, state: 2 },
    suspended: false,
  }

  return (
    <div className="note-layout">
      <form className="form note-form" onSubmit={submit} onPaste={onPaste} noValidate>
        <fieldset className="form-section">
          <legend>Nội dung</legend>
          <label className="field">
            <span className="field-label">Tập</span>
            <select className="input" value={form.deckId} onChange={(e) => set({ deckId: e.target.value })}>
              {decks.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.path}
                </option>
              ))}
            </select>
          </label>
          <div className="field">
            <label className="field-label" htmlFor={fieldId('word')}>
              Từ
            </label>
            <input
              id={fieldId('word')}
              className="input input-ja"
              lang="ja"
              value={form.word}
              readOnly={readingsBlock}
              onChange={(e) => set({ word: e.target.value })}
              {...errorProps('word')}
            />
            {readingsBlock && <p className="field-hint">Chữ Hán của khối cách đọc không đổi được.</p>}
            {fieldError('word')}
          </div>
          <div className="field">
            <label className="field-label" htmlFor={fieldId('reading')}>
              {readingsBlock ? 'Các cách đọc (ngăn bằng 、)' : 'Cách đọc'}
            </label>
            <input
              id={fieldId('reading')}
              className="input input-ja"
              lang="ja"
              value={form.reading}
              aria-describedby={errors.reading ? fieldId('reading-error') : fieldId('reading-hint')}
              aria-invalid={errors.reading ? true : undefined}
              onChange={(e) => set({ reading: e.target.value })}
            />
            <p id={fieldId('reading-hint')} className="field-hint">
              {readingsBlock
                ? 'Dấu chấm đánh dấu chỗ bắt đầu okurigana, ví dụ かか.える.'
                : 'Gõ kana hoặc romaji (tự đổi sang hiragana); từ chỉ có kana thì để trống. Dấu chấm đánh dấu okurigana, ví dụ た.べる.'}
            </p>
            {fieldError('reading')}
          </div>
          {!readingsBlock && (
            <div className="field">
              <label className="field-label" htmlFor={fieldId('meaning')}>
                Nghĩa
              </label>
              <textarea
                id={fieldId('meaning')}
                className="input"
                rows={2}
                value={form.meaning}
                onChange={(e) => set({ meaning: e.target.value })}
                {...errorProps('meaning')}
              />
              {fieldError('meaning')}
            </div>
          )}
          <div className="field-row">
            <label className="field">
              <span className="field-label">Hán Việt</span>
              <input className="input" value={form.hanviet} onChange={(e) => set({ hanviet: e.target.value })} />
            </label>
            <label className="field">
              <span className="field-label">Từ loại</span>
              <input className="input" value={form.pos} onChange={(e) => set({ pos: e.target.value })} />
            </label>
            <label className="field field-narrow">
              <span className="field-label">JLPT</span>
              <select className="input" value={form.jlpt} onChange={(e) => set({ jlpt: e.target.value as FormState['jlpt'] })}>
                <option value="">Không có</option>
                {JLPT_LEVELS.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="field">
            <span className="field-label">Tag (ngăn bằng dấu phẩy)</span>
            <input className="input" value={form.tags} onChange={(e) => set({ tags: e.target.value })} />
          </label>
        </fieldset>

        <fieldset className="form-section">
          <legend>Ví dụ</legend>
          {form.examples.length === 0 && <p className="field-hint">Chưa có câu ví dụ.</p>}
          {form.examples.map((ex, i) => (
            <div key={ex.key} className="example-row">
              <label className="field">
                <span className="field-label">Câu ví dụ {i + 1}</span>
                <input
                  id={i === 0 ? fieldId('examples') : undefined}
                  className="input input-ja"
                  lang="ja"
                  value={ex.jp}
                  onChange={(e) => setExample(ex.key, { jp: e.target.value })}
                />
              </label>
              <label className="field">
                <span className="field-label">Cách đọc câu {i + 1}</span>
                <input
                  className="input input-ja"
                  lang="ja"
                  value={ex.reading}
                  onChange={(e) => setExample(ex.key, { reading: e.target.value })}
                />
              </label>
              <label className="field">
                <span className="field-label">Nghĩa câu {i + 1}</span>
                <input className="input" value={ex.vi} onChange={(e) => setExample(ex.key, { vi: e.target.value })} />
              </label>
              <Button
                variant="ghost"
                className="example-remove"
                onClick={() => set({ examples: form.examples.filter((x) => x.key !== ex.key) })}
              >
                Xóa ví dụ {i + 1}
              </Button>
            </div>
          ))}
          {fieldError('examples')}
          <Button
            onClick={() => set({ examples: [...form.examples, { key: nextExampleKey(), jp: '', reading: '', vi: '' }] })}
          >
            Thêm ví dụ
          </Button>
        </fieldset>

        <fieldset className="form-section">
          <legend>Ghi nhớ</legend>
          <label className="field">
            <span className="field-label">Mẹo nhớ</span>
            <textarea
              ref={mnemonicRef}
              className="input"
              rows={3}
              value={form.mnemonic}
              onChange={(e) => set({ mnemonic: e.target.value })}
            />
          </label>
          <label className="field">
            <span className="field-label">Âm gần giống</span>
            <input className="input" value={form.soundAlike} onChange={(e) => set({ soundAlike: e.target.value })} />
          </label>
          <div className="field">
            <label className="field-label" htmlFor={fieldId('pitch')}>
              Cao độ (số mora của trọng âm, ngăn bằng dấu phẩy)
            </label>
            <input
              id={fieldId('pitch')}
              className="input input-short"
              inputMode="numeric"
              value={form.pitch}
              onChange={(e) => set({ pitch: e.target.value })}
              {...errorProps('pitch')}
            />
            {fieldError('pitch')}
          </div>
          <div className="field">
            <span className="field-label">Ảnh minh họa</span>
            <p className="field-hint">Dán ảnh (Ctrl+V) vào form hoặc chọn file; ảnh được thu nhỏ còn tối đa 400 px.</p>
            {form.image && <img className="note-image" src={form.image} alt={`Ảnh minh họa cho ${form.word || 'từ này'}`} />}
            <div className="field-actions">
              <label className="btn btn-secondary file-pick">
                Chọn ảnh
                <input
                  type="file"
                  accept="image/*"
                  className="visually-hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    e.target.value = ''
                    if (file) void takeImage(file)
                  }}
                />
              </label>
              {form.image && (
                <Button variant="ghost" onClick={() => set({ image: undefined })}>
                  Xóa ảnh
                </Button>
              )}
            </div>
          </div>
        </fieldset>

        <div className="form-actions">
          <Button variant="primary" type="submit" disabled={busy}>
            Lưu
          </Button>
          <Button onClick={() => leave(note?.deckId ?? form.deckId)}>Hủy</Button>
        </div>
      </form>

      <section className="note-preview" aria-label="Xem trước thẻ">
        <h2 className="section-title">Xem trước thẻ</h2>
        {form.word.trim() === '' ? (
          <p className="field-hint">Nhập từ để xem trước thẻ.</p>
        ) : (
          // The card as it looks once flipped: front above the dashed line, back below.
          <div className="study-card">
            <CardFront card={previewCard} note={previewNote} />
            <CardBack
              card={previewCard}
              note={previewNote}
              showHanviet={settings?.showHanviet ?? true}
              forgotten={false}
              preview
            />
          </div>
        )}
      </section>
    </div>
  )
}

/** The note's cards with their schedule, and every grading of them, newest first. */
function CardsAndHistory({ cards, logs }: { cards: Card[]; logs: ReviewLog[] }) {
  const kindOf = new Map(cards.map((c) => [c.id, c.kind]))
  const kindOrder = Object.keys(KIND_LABELS)
  const sorted = [...cards].sort((a, b) => kindOrder.indexOf(a.kind) - kindOrder.indexOf(b.kind))
  const newestFirst = [...logs].reverse()
  return (
    <>
      <section className="note-section">
        <h2 className="section-title">Các thẻ</h2>
        <div className="table-wrap">
          <table className="table" aria-label="Các thẻ của từ">
            <thead>
              <tr>
                <th scope="col">Kiểu</th>
                <th scope="col">Trạng thái</th>
                <th scope="col">Đến hạn</th>
                <th scope="col">Độ ổn định</th>
                <th scope="col">Lần quên</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((c) => {
                const fresh = c.fsrs.state === 0
                return (
                  <tr key={c.id}>
                    <td>{KIND_LABELS[c.kind]}</td>
                    <td>{STATUS_LABELS[noteStatus([c])]}</td>
                    <td>{fresh ? 'Chưa học' : formatDateTime(c.fsrs.due)}</td>
                    <td>{fresh ? '—' : `${formatDecimal(c.fsrs.stability)} ngày`}</td>
                    <td>{c.fsrs.lapses}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>
      <section className="note-section">
        <h2 className="section-title">Lịch sử chấm</h2>
        {newestFirst.length === 0 ? (
          <p className="field-hint">Chưa chấm lần nào.</p>
        ) : (
          <div className="table-wrap">
            <table className="table" aria-label="Lịch sử chấm">
              <thead>
                <tr>
                  <th scope="col">Ngày</th>
                  <th scope="col">Thẻ</th>
                  <th scope="col">Nút</th>
                  <th scope="col">Thời gian</th>
                </tr>
              </thead>
              <tbody>
                {newestFirst.map((l) => {
                  const kind = kindOf.get(l.cardId)
                  return (
                    <tr key={l.id}>
                      <td>{formatDateTime(l.reviewedAt)}</td>
                      <td>{kind ? KIND_LABELS[kind] : '—'}</td>
                      <td>
                        {RATING_LABELS[l.rating]}
                        {l.mode === 'practice' && <span className="table-sub">Luyện tập</span>}
                      </td>
                      <td>{formatDecimal(l.durationMs / 1000)} giây</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  )
}
