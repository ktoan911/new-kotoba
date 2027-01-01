import { useDeferredValue, useId, useMemo, useRef, useState, type ChangeEvent, type DragEvent, type ReactNode } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { getDb } from '../../db/db'
import { applyImport, importIntoNewDeck, loadDeckNotes, loadSampleN5Text } from '../../db/importService'
import { loadWordOwners } from '../../db/sameWord'
import { saveSettings } from '../../db/settings'
import { useLiveQuery } from '../../hooks/useLiveQuery'
import { decodeText } from '../../lib/flashImport/decode'
import { planImport, type ExistingNote, type PlanRow } from '../../lib/flashImport/plan'
import { detectFaceSep, splitCards, unclosedQuoteLine, type CardSep, type FaceSep } from '../../lib/flashImport/split'
import Button, { LinkButton } from '../../ui/Button'
import Icon, { type IconName } from '../../ui/icons'
import { toast } from '../../ui/toast-store'
import { deckOptions } from '../deck/deckActions'
import ImportPreview, { countByStatus, ownersOf } from './ImportPreview'
import './import.css'

/** Nhập thẻ (spec §5.4): source, separators, live preview, target deck, import. `?deck=<id>` preselects it. */

type FaceChoice = 'tab' | 'comma' | 'dash' | 'custom'
type CardChoice = 'newline' | 'semicolon' | 'custom'

const FACE_CHOICES: { value: FaceChoice; label: string }[] = [
  { value: 'tab', label: 'Tab' },
  { value: 'comma', label: 'Dấu phẩy' },
  { value: 'dash', label: 'Gạch ngang ( - )' },
  { value: 'custom', label: 'Tùy chỉnh' },
]

const CARD_CHOICES: { value: CardChoice; label: string }[] = [
  { value: 'newline', label: 'Xuống dòng' },
  { value: 'semicolon', label: 'Chấm phẩy' },
  { value: 'custom', label: 'Tùy chỉnh' },
]

const SAMPLE_DECK = 'Mẫu N5'

interface Done {
  deckId: string
  added: number
  updated: number
}

/** After the first import the app has data worth keeping: ask the browser to keep it (TK §6.1). */
function requestPersistentStorage(): void {
  try {
    void navigator.storage?.persist?.()?.catch(() => undefined)
  } catch {
    // Not supported: nothing to do.
  }
}

const loadDecks = () =>
  getDb()
    .decks.toArray()
    .then((decks) => deckOptions(decks))

export default function ImportPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const uid = useId()
  const decks = useLiveQuery(loadDecks, [])

  const [text, setText] = useState('')
  // The face separator follows the text (detectFaceSep) until the learner picks one.
  const [faceChoice, setFaceChoice] = useState<FaceChoice>()
  const [faceCustom, setFaceCustom] = useState('')
  const [cardChoice, setCardChoice] = useState<CardChoice>('newline')
  const [cardCustom, setCardCustom] = useState('')
  const [swap, setSwap] = useState(false)
  const [mode, setMode] = useState<'existing' | 'new'>()
  const [deckId, setDeckId] = useState(params.get('deck') ?? '')
  const [newName, setNewName] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<Done>()
  const [dragging, setDragging] = useState(false)
  // The bundled sample text, while the box still holds it unedited: then only missing words are added.
  const [sampleText, setSampleText] = useState<string>()
  // New words another card already holds: left out when the learner says so.
  const [skipOwned, setSkipOwned] = useState(false)
  const persistAsked = useRef(false)

  const source = useDeferredValue(text)
  const detected = useMemo(() => detectFaceSep(source), [source])
  const face: FaceChoice = faceChoice ?? detected

  // Target: the deck from ?deck= (or the first deck); a new deck when there is none.
  const chosenDeck = decks?.find((x) => x.id === deckId) ?? decks?.[0]
  const target = mode ?? (chosenDeck ? 'existing' : 'new')
  const targetDeckId = target === 'existing' ? chosenDeck?.id : undefined
  // Tagged with the deck it was read for: right after a switch the hook still returns the previous deck's
  // notes, and planning against them would show this deck's duplicates as "Mới". A mismatch is "loading".
  const existingRead = useLiveQuery(
    (): Promise<{ deckId?: string; notes: ExistingNote[] }> =>
      targetDeckId === undefined
        ? Promise.resolve({ deckId: undefined, notes: [] })
        : loadDeckNotes(getDb(), targetDeckId).then((notes) => ({ deckId: targetDeckId, notes })),
    [targetDeckId],
  )
  const existing = existingRead !== undefined && existingRead.deckId === targetDeckId ? existingRead.notes : undefined

  const cards = useMemo(() => {
    const faceSep: FaceSep = face === 'custom' ? { custom: faceCustom } : face
    const cardSep: CardSep = cardChoice === 'custom' ? { custom: cardCustom } : cardChoice
    return splitCards(source, { face: faceSep, card: cardSep, swap })
  }, [source, face, faceCustom, cardChoice, cardCustom, swap])
  const owners = useLiveQuery(() => loadWordOwners(getDb()), [])
  const planned = useMemo(
    () => {
      if (existing === undefined) return []
      const planned = planImport(cards, existing, targetDeckId ?? '')
      // Like the button on Học hôm nay: sample words already in the deck keep their back (it may be a converted or edited one).
      if (sampleText === undefined || text !== sampleText) return planned
      return planned.map((r): PlanRow => (r.status === 'update' ? { ...r, status: 'duplicate' } : r))
    },
    [cards, existing, targetDeckId, sampleText, text],
  )
  const owned = useMemo(() => planned.filter((r) => ownersOf(r, owners).length > 0).length, [planned, owners])
  const rows = useMemo(
    () =>
      skipOwned ? planned.map((r): PlanRow => (ownersOf(r, owners).length > 0 ? { ...r, status: 'duplicate' } : r)) : planned,
    [planned, owners, skipOwned],
  )
  const quoteLine = unclosedQuoteLine(cards, face === 'custom' ? { custom: faceCustom } : face)
  const counts = countByStatus(rows)
  const toWrite = counts.new + counts.update
  const ready = toWrite > 0 && !busy && existing !== undefined && owners !== undefined && (target === 'existing' ? targetDeckId !== undefined : newName.trim() !== '')

  const readFile = async (file: File) => {
    try {
      setText(decodeText(new Uint8Array(await file.arrayBuffer())))
    } catch {
      toast.show({ message: 'Không đọc được tệp này. Hãy thử tệp khác.' })
    }
  }

  const pickFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (file) void readFile(file)
  }

  /** A file dropped on the paste area is read like a picked one; dropped text is left to the textarea. */
  const dropFile = (e: DragEvent<HTMLElement>) => {
    setDragging(false)
    const file = e.dataTransfer.files[0]
    if (!file) return
    e.preventDefault()
    void readFile(file)
  }

  const loadSample = async () => {
    try {
      const sample = await loadSampleN5Text()
      setText(sample)
      setSampleText(sample)
      setFaceChoice('tab')
      setCardChoice('newline')
      setSwap(false)
      const sampleDeck = decks?.find((x) => x.path === SAMPLE_DECK)
      if (sampleDeck) {
        setMode('existing')
        setDeckId(sampleDeck.id)
      } else {
        setMode('new')
        setNewName(SAMPLE_DECK)
      }
    } catch {
      toast.show({ message: 'Không tải được bộ mẫu N5. Hãy thử lại.' })
    }
  }

  const runImport = async () => {
    setBusy(true)
    try {
      const d = getDb()
      const result =
        target === 'existing' && targetDeckId !== undefined
          ? { deckId: targetDeckId, ...(await applyImport(d, targetDeckId, rows)) }
          : await importIntoNewDeck(d, newName.trim(), rows)
      if (!persistAsked.current) {
        persistAsked.current = true
        requestPersistentStorage()
      }
      setDone(result)
    } catch (e) {
      toast.show({ message: e instanceof Error && e.message !== '' ? e.message : 'Không nhập được. Hãy thử lại.' })
    } finally {
      setBusy(false)
    }
  }

  const studyNow = async (id: string) => {
    try {
      await saveSettings(getDb(), { selectedDeckIds: [id] })
      navigate('/')
    } catch {
      toast.show({ message: 'Không chọn được tập để học. Hãy thử lại.' })
    }
  }

  const header = (
    <header className="page-head">
      <div className="page-head-text">
        <h1 className="page-title">Nhập thẻ</h1>
        <p className="page-sub">Dán danh sách từ hoặc chọn tệp, xem trước, rồi nhập vào một tập.</p>
      </div>
    </header>
  )

  if (done) {
    return (
      <div className="page import-page">
        {header}
        <section className="import-done panel" aria-label="Kết quả">
          <span className="import-done-mark" aria-hidden="true">
            <Icon name="check" size={32} />
          </span>
          <h2 className="import-done-title">Đã nhập xong</h2>
          <p role="status">
            Đã thêm {done.added} thẻ, cập nhật {done.updated} thẻ.
          </p>
          <div className="import-actions">
            <Button variant="primary" onClick={() => void studyNow(done.deckId)}>
              <Icon name="study" />
              Học ngay
            </Button>
            <LinkButton to={`/decks/${done.deckId}`}>Xem trong Kho từ</LinkButton>
            <Button
              variant="ghost"
              onClick={() => {
                setDone(undefined)
                setText('')
                setMode(undefined)
                setDeckId(done.deckId)
              }}
            >
              Nhập tiếp
            </Button>
          </div>
        </section>
      </div>
    )
  }

  return (
    <div className="page import-page">
      {header}

      <div className="import-layout">
        <div className="import-steps">
          <Step id={`${uid}-source`} n={1} icon="file" title="Nguồn">
            <div
              className="dropzone"
              data-dragging={dragging || undefined}
              onDragOver={(e) => {
                if (e.dataTransfer.types.includes('Files')) {
                  e.preventDefault()
                  setDragging(true)
                }
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={dropFile}
            >
              <label className="field">
                <span className="field-label">Dán văn bản hoặc nội dung file</span>
                <textarea
                  className="input import-text"
                  rows={8}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder={'学生\tがくせい · học sinh\n先生\tせんせい · giáo viên'}
                />
              </label>
              <p className="field-hint">Mỗi dòng một thẻ: mặt trước, dấu ngăn, mặt sau. Có thể kéo thả tệp vào đây.</p>
            </div>
            <div className="import-actions">
              <label className="btn btn-secondary btn-sm file-pick">
                <Icon name="upload" />
                Chọn tệp (.txt, .csv, .tsv)
                <input type="file" accept=".txt,.csv,.tsv,text/plain,text/csv,text/tab-separated-values" className="visually-hidden" onChange={pickFile} />
              </label>
              <Button variant="ghost" className="btn-sm" onClick={() => void loadSample()}>
                Dùng bộ mẫu N5
              </Button>
            </div>
          </Step>

          <Step id={`${uid}-split`} n={2} icon="flip" title="Cách tách">
            <fieldset className="segmented">
              <legend className="field-label">Giữa mặt trước và mặt sau</legend>
              <div className="segmented-track">
                {FACE_CHOICES.map((c) => (
                  <label key={c.value} className="segment">
                    <input type="radio" name={`${uid}-face`} checked={face === c.value} onChange={() => setFaceChoice(c.value)} />
                    {c.label}
                  </label>
                ))}
              </div>
            </fieldset>
            {face === 'custom' && (
              <label className="field">
                <span className="field-label">Dấu ngăn mặt tùy chỉnh</span>
                <input className="input input-short" value={faceCustom} onChange={(e) => setFaceCustom(e.target.value)} />
              </label>
            )}
            <fieldset className="segmented">
              <legend className="field-label">Giữa các thẻ</legend>
              <div className="segmented-track">
                {CARD_CHOICES.map((c) => (
                  <label key={c.value} className="segment">
                    <input type="radio" name={`${uid}-card`} checked={cardChoice === c.value} onChange={() => setCardChoice(c.value)} />
                    {c.label}
                  </label>
                ))}
              </div>
            </fieldset>
            {cardChoice === 'custom' && (
              <label className="field">
                <span className="field-label">Dấu ngăn thẻ tùy chỉnh</span>
                <input className="input input-short" value={cardCustom} onChange={(e) => setCardCustom(e.target.value)} />
              </label>
            )}
            <label className="switch-row">
              <span className="switch-label">Đổi mặt trước/sau</span>
              <input type="checkbox" role="switch" className="switch" checked={swap} onChange={(e) => setSwap(e.target.checked)} />
            </label>
          </Step>

          <Step id={`${uid}-target`} n={3} icon="decks" title="Nhập vào">
            <fieldset className="segmented">
              <legend className="visually-hidden">Tập nhận thẻ</legend>
              <div className="segmented-track">
                <label className="segment">
                  <input
                    type="radio"
                    name={`${uid}-target`}
                    checked={target === 'existing'}
                    disabled={!decks || decks.length === 0}
                    onChange={() => setMode('existing')}
                  />
                  Tập có sẵn
                </label>
                <label className="segment">
                  <input type="radio" name={`${uid}-target`} checked={target === 'new'} onChange={() => setMode('new')} />
                  Tập mới
                </label>
              </div>
            </fieldset>
            {target === 'existing' && chosenDeck && (
              <div className="field">
                {/* Not a wrapping label: that would add the chosen deck to the select's accessible name. */}
                <label className="field-label" htmlFor={`${uid}-deck`}>
                  Tập
                </label>
                <select
                  id={`${uid}-deck`}
                  className="input"
                  value={chosenDeck.id}
                  onChange={(e) => setDeckId(e.target.value)}
                >
                  {decks?.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.path}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {target === 'new' && (
              <label className="field">
                <span className="field-label">Tên tập mới</span>
                <input className="input" value={newName} onChange={(e) => setNewName(e.target.value)} />
              </label>
            )}
          </Step>
        </div>

        <div className="import-side">
          <Step id={`${uid}-preview`} n={4} icon="check" title="Xem trước">
            {owned > 0 && (
              <div className="import-warning">
                <p role="status">{owned} từ mới đã có sẵn trong Kho từ. Tên tập ghi ở từng dòng bên dưới.</p>
                <label className="switch-row">
                  <span className="switch-label">Bỏ qua {owned} từ này</span>
                  <input type="checkbox" role="switch" className="switch" checked={skipOwned} onChange={(e) => setSkipOwned(e.target.checked)} />
                </label>
              </div>
            )}
            <ImportPreview owners={owners} rows={rows} loading={existing === undefined && cards.length > 0} quoteLine={quoteLine} />
          </Step>

          <div className="import-submit">
            <Button variant="primary" className="btn-lg" disabled={!ready} onClick={() => void runImport()}>
              <Icon name="upload" />
              Nhập {toWrite} thẻ
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}

/** One numbered step of the importer: a card with the step's number, icon and title. */
function Step({ id, n, icon, title, children }: { id: string; n: number; icon: IconName; title: string; children: ReactNode }) {
  return (
    <section className="import-step panel" aria-labelledby={id}>
      <h2 id={id} className="step-title">
        <span className="step-num" aria-hidden="true">
          {n}
        </span>
        <span className="step-name">{title}</span>
        <Icon name={icon} className="step-icon" />
      </h2>
      <div className="step-body">{children}</div>
    </section>
  )
}
