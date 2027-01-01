import { useId, useState, type FormEvent } from 'react'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { getDb } from '../../db/db'
import { addNote, getNoteDetail, updateNote, type NoteInput } from '../../db/notes'
import type { Card, Note, ReviewLog } from '../../db/types'
import { useLiveQuery } from '../../hooks/useLiveQuery'
import { normalizeFace } from '../../lib/flashImport/split'
import { noteStatus, STATUS_LABELS } from '../../lib/stats'
import Button, { LinkButton } from '../../ui/Button'
import EmptyState from '../../ui/EmptyState'
import { toast } from '../../ui/toast-store'
import { FaceText, Labels } from '../study/CardFront'
import { parseTags } from './BulkBar'
import SameWordWarning from './SameWordWarning'
import { deckOptions, type DeckOption } from './deckActions'
import { formatDateTime, formatDecimal } from '../../lib/format'
import '../study/study.css'
import './deck.css'
import Icon from '../../ui/icons'

/** Add and edit a card (spec §5.6): front, back, deck, tags; card preview, schedule and review history. */

/** Old logs may carry Khó (2) and Dễ (4) from phase 1's four grades. */
const RATING_LABELS: Record<ReviewLog['rating'], string> = { 1: 'Chưa thuộc', 2: 'Khó', 3: 'Đã thuộc', 4: 'Dễ' }

interface FormState {
  deckId: string
  front: string
  back: string
  tags: string
}

type FieldKey = 'front' | 'back'
type Errors = Partial<Record<FieldKey, string>>
/** Order of the fields on the page, to focus the first invalid one. */
const FIELD_ORDER: FieldKey[] = ['front', 'back']

function initialState(note: Note | undefined, deckId: string): FormState {
  return { deckId, front: note?.front ?? '', back: note?.back ?? '', tags: note?.tags.join(', ') ?? '' }
}

function validate(f: FormState): Errors {
  const errors: Errors = {}
  if (normalizeFace(f.front) === '') errors.front = 'Hãy nhập mặt trước.'
  if (normalizeFace(f.back) === '') errors.back = 'Hãy nhập mặt sau.'
  return errors
}

/** Faces normalized as import compares them (trimmed, NFC, LF), so a re-import finds the card. */
function toInput(f: FormState): NoteInput {
  return { front: normalizeFace(f.front), back: normalizeFace(f.back), tags: parseTags(f.tags) }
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
  const title = id === undefined ? 'Thêm thẻ' : 'Sửa thẻ'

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
        title="Không tìm thấy thẻ này"
        body={<p>Từ này có thể đã bị xóa.</p>}
        actions={<LinkButton to="/decks">Về Kho từ</LinkButton>}
      />
    )
  } else if (decks.length === 0) {
    body = (
      <EmptyState
        title="Chưa có tập nào"
        body={<p>Hãy tạo một tập trong Kho từ trước khi thêm thẻ.</p>}
        actions={<LinkButton to="/decks">Mở Kho từ</LinkButton>}
      />
    )
  } else {
    const wanted = params.get('deck')
    const deckId = detail?.note.deckId ?? (decks.some((x) => x.id === wanted) ? wanted! : decks[0].id)
    body = (
      <>
        <NoteForm key={id ?? 'new'} note={detail?.note} decks={decks} initialDeckId={deckId} />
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
  decks: DeckOption[]
  initialDeckId: string
}

function NoteForm({ note, decks, initialDeckId }: NoteFormProps) {
  const navigate = useNavigate()
  const location = useLocation()
  const [form, setForm] = useState(() => initialState(note, initialDeckId))
  const [errors, setErrors] = useState<Errors>({})
  const [busy, setBusy] = useState(false)
  const uid = useId()
  const fieldId = (key: string) => `${uid}-${key}`
  const set = (patch: Partial<FormState>) => setForm((f) => ({ ...f, ...patch }))

  const leave = (deckId: string) => {
    // Back to where the learner came from (study card, deck table); a direct link opens the deck.
    if (location.key !== 'default') navigate(-1)
    else navigate(`/decks/${deckId}`)
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const found = validate(form)
    setErrors(found)
    const first = FIELD_ORDER.find((k) => found[k])
    if (first) {
      document.getElementById(fieldId(first))?.focus()
      return
    }
    setBusy(true)
    const d = getDb()
    const input = toInput(form)
    try {
      if (!note) {
        await addNote(d, form.deckId, input)
        toast.show({ message: `Đã thêm thẻ ${input.front}` })
        navigate(`/decks/${form.deckId}`)
        return
      }
      await updateNote(d, note.id, { ...input, deckId: form.deckId })
      toast.show({ message: `Đã lưu thẻ ${input.front}` })
      leave(form.deckId)
    } catch {
      toast.show({ message: 'Không lưu được thẻ. Hãy thử lại.' })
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
    ...toInput(form),
    tags: parseTags(form.tags),
  }
  const previewCard: Card = {
    id: 'preview',
    noteId: previewNote.id,
    fsrs: { due: 0, stability: 0, difficulty: 0, scheduled_days: 0, learning_steps: 0, reps: 1, lapses: 0, state: 2 },
    suspended: false,
  }

  return (
    <div className="note-layout">
      <form className="form note-form panel" onSubmit={submit} noValidate>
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
          <label className="field-label" htmlFor={fieldId('front')}>
            Mặt trước
          </label>
          <textarea
            id={fieldId('front')}
            className="input input-ja note-face note-face-front"
            lang="ja"
            rows={2}
            placeholder="学生"
            value={form.front}
            onChange={(e) => set({ front: e.target.value })}
            {...errorProps('front')}
          />
          {fieldError('front')}
          {(!note || normalizeFace(form.front) !== note.front) && <SameWordWarning front={form.front} exceptId={note?.id} />}
        </div>
        <div className="field">
          <label className="field-label" htmlFor={fieldId('back')}>
            Mặt sau
          </label>
          <textarea
            id={fieldId('back')}
            className="input note-face"
            rows={4}
            placeholder="がくせい · học sinh"
            value={form.back}
            onChange={(e) => set({ back: e.target.value })}
            {...errorProps('back')}
          />
          {fieldError('back')}
        </div>
        <label className="field">
          <span className="field-label">Nhãn (ngăn bằng dấu phẩy)</span>
          <input className="input" value={form.tags} onChange={(e) => set({ tags: e.target.value })} />
        </label>

        <div className="form-actions">
          <Button onClick={() => leave(note?.deckId ?? form.deckId)}>Hủy</Button>
          <Button variant="primary" type="submit" disabled={busy}>
            <Icon name="check" />
            Lưu
          </Button>
        </div>
      </form>

      <section className="note-preview" aria-label="Xem trước thẻ">
        <h2 className="note-preview-title">Xem trước</h2>
        {/* The two faces side by side, as small flashcards. */}
        <div className="mini-cards">
          <div className="mini-card">
            <span className="mini-card-face">Mặt trước</span>
            <Labels card={previewCard} note={previewNote} />
            {previewNote.front === '' ? (
              <p className="mini-card-empty">Chưa có mặt trước</p>
            ) : (
              <FaceText note={previewNote} face="front" />
            )}
          </div>
          <div className="mini-card">
            <span className="mini-card-face">Mặt sau</span>
            {previewNote.back === '' ? (
              <p className="mini-card-empty">Chưa có mặt sau</p>
            ) : (
              <FaceText note={previewNote} face="back" />
            )}
          </div>
        </div>
      </section>
    </div>
  )
}

/** The note's card with its schedule, and every grading of it, newest first. */
function CardsAndHistory({ cards, logs }: { cards: Card[]; logs: ReviewLog[] }) {
  const newestFirst = [...logs].reverse()
  return (
    <>
      <section className="note-section">
        <h2 className="section-title">
          <span className="section-icon">
            <Icon name="calendar" />
          </span>
          Lịch ôn
        </h2>
        <div className="table-wrap">
          <table className="table" aria-label="Lịch ôn của thẻ">
            <thead>
              <tr>
                <th scope="col">Trạng thái</th>
                <th scope="col">Đến hạn</th>
                <th scope="col">Độ ổn định</th>
                <th scope="col">Lần quên</th>
              </tr>
            </thead>
            <tbody>
              {cards.map((c) => {
                const fresh = c.fsrs.state === 0
                return (
                  <tr key={c.id}>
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
        <h2 className="section-title">
          <span className="section-icon">
            <Icon name="stats" />
          </span>
          Lịch sử chấm
        </h2>
        {newestFirst.length === 0 ? (
          <p className="field-hint">Chưa chấm lần nào.</p>
        ) : (
          <div className="table-wrap">
            <table className="table" aria-label="Lịch sử chấm">
              <thead>
                <tr>
                  <th scope="col">Ngày</th>
                  <th scope="col">Nút</th>
                  <th scope="col">Thời gian</th>
                </tr>
              </thead>
              <tbody>
                {newestFirst.map((l) => (
                  <tr key={l.id}>
                    <td>{formatDateTime(l.reviewedAt)}</td>
                    <td>
                      {RATING_LABELS[l.rating]}
                      {l.mode === 'practice' && <span className="table-sub">Luyện tập</span>}
                    </td>
                    <td>{formatDecimal(l.durationMs / 1000)} giây</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  )
}
