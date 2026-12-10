import { useDeferredValue, useId, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { getDb } from '../../db/db'
import { applyImport, importIntoNewDeck, loadDeckNotes, loadSampleN5Text } from '../../db/importService'
import { saveSettings } from '../../db/settings'
import { useLiveQuery } from '../../hooks/useLiveQuery'
import { planImport } from '../../lib/flashImport/plan'
import { detectFaceSep, splitCards, type CardSep, type FaceSep } from '../../lib/flashImport/split'
import Button, { LinkButton } from '../../ui/Button'
import { toast } from '../../ui/toast-store'
import { deckOptions } from '../deck/deckActions'
import ImportPreview, { countByStatus } from './ImportPreview'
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
  const persistAsked = useRef(false)

  const source = useDeferredValue(text)
  const detected = useMemo(() => detectFaceSep(source), [source])
  const face: FaceChoice = faceChoice ?? detected

  // Target: the deck from ?deck= (or the first deck); a new deck when there is none.
  const chosenDeck = decks?.find((x) => x.id === deckId) ?? decks?.[0]
  const target = mode ?? (chosenDeck ? 'existing' : 'new')
  const targetDeckId = target === 'existing' ? chosenDeck?.id : undefined
  const existing = useLiveQuery(
    () => (targetDeckId === undefined ? Promise.resolve([]) : loadDeckNotes(getDb(), targetDeckId)),
    [targetDeckId],
  )

  const cards = useMemo(() => {
    const faceSep: FaceSep = face === 'custom' ? { custom: faceCustom } : face
    const cardSep: CardSep = cardChoice === 'custom' ? { custom: cardCustom } : cardChoice
    return splitCards(source, { face: faceSep, card: cardSep, swap })
  }, [source, face, faceCustom, cardChoice, cardCustom, swap])
  const rows = useMemo(() => planImport(cards, existing ?? [], targetDeckId ?? ''), [cards, existing, targetDeckId])
  const counts = countByStatus(rows)
  const toWrite = counts.new + counts.update
  const ready = toWrite > 0 && !busy && existing !== undefined && (target === 'existing' ? targetDeckId !== undefined : newName.trim() !== '')

  const pickFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      setText(await file.text())
    } catch {
      toast.show({ message: 'Không đọc được tệp này. Hãy thử tệp khác.' })
    }
  }

  const loadSample = async () => {
    try {
      setText(await loadSampleN5Text())
      setFaceChoice('tab')
      setCardChoice('newline')
      setSwap(false)
      const sample = decks?.find((x) => x.path === SAMPLE_DECK)
      if (sample) {
        setMode('existing')
        setDeckId(sample.id)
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

  if (done) {
    return (
      <div className="page import-page">
        <h1 className="page-title">Nhập thẻ</h1>
        <section className="import-done" aria-label="Kết quả">
          <p role="status">
            Đã thêm {done.added} thẻ, cập nhật {done.updated} thẻ.
          </p>
          <div className="import-actions">
            <Button variant="primary" onClick={() => void studyNow(done.deckId)}>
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
      <h1 className="page-title">Nhập thẻ</h1>

      <section className="import-section" aria-labelledby={`${uid}-source`}>
        <h2 id={`${uid}-source`} className="section-title">
          Nguồn
        </h2>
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
        <div className="import-actions">
          <label className="btn btn-secondary file-pick">
            Chọn tệp (.txt, .csv, .tsv)
            <input type="file" accept=".txt,.csv,.tsv,text/plain,text/csv,text/tab-separated-values" className="visually-hidden" onChange={pickFile} />
          </label>
          <Button onClick={() => void loadSample()}>Dùng bộ mẫu N5</Button>
        </div>
      </section>

      <section className="import-section" aria-labelledby={`${uid}-split`}>
        <h2 id={`${uid}-split`} className="section-title">
          Cách tách
        </h2>
        <fieldset className="choices">
          <legend className="field-label">Giữa mặt trước và mặt sau</legend>
          {FACE_CHOICES.map((c) => (
            <label key={c.value} className="choice">
              <input type="radio" name={`${uid}-face`} checked={face === c.value} onChange={() => setFaceChoice(c.value)} />
              {c.label}
            </label>
          ))}
          {face === 'custom' && (
            <label className="field">
              <span className="field-label">Dấu ngăn mặt tùy chỉnh</span>
              <input className="input input-short" value={faceCustom} onChange={(e) => setFaceCustom(e.target.value)} />
            </label>
          )}
        </fieldset>
        <fieldset className="choices">
          <legend className="field-label">Giữa các thẻ</legend>
          {CARD_CHOICES.map((c) => (
            <label key={c.value} className="choice">
              <input type="radio" name={`${uid}-card`} checked={cardChoice === c.value} onChange={() => setCardChoice(c.value)} />
              {c.label}
            </label>
          ))}
          {cardChoice === 'custom' && (
            <label className="field">
              <span className="field-label">Dấu ngăn thẻ tùy chỉnh</span>
              <input className="input input-short" value={cardCustom} onChange={(e) => setCardCustom(e.target.value)} />
            </label>
          )}
        </fieldset>
        <label className="choice">
          <input type="checkbox" checked={swap} onChange={(e) => setSwap(e.target.checked)} />
          Đổi mặt trước/sau
        </label>
      </section>

      <section className="import-section" aria-labelledby={`${uid}-target`}>
        <h2 id={`${uid}-target`} className="section-title">
          Nhập vào
        </h2>
        <fieldset className="choices">
          <legend className="visually-hidden">Tập nhận thẻ</legend>
          <label className="choice">
            <input
              type="radio"
              name={`${uid}-target`}
              checked={target === 'existing'}
              disabled={!decks || decks.length === 0}
              onChange={() => setMode('existing')}
            />
            Tập có sẵn
          </label>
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
          <label className="choice">
            <input type="radio" name={`${uid}-target`} checked={target === 'new'} onChange={() => setMode('new')} />
            Tập mới
          </label>
          {target === 'new' && (
            <label className="field">
              <span className="field-label">Tên tập mới</span>
              <input className="input" value={newName} onChange={(e) => setNewName(e.target.value)} />
            </label>
          )}
        </fieldset>
      </section>

      <ImportPreview rows={rows} />

      <div className="import-actions import-submit">
        <Button variant="primary" disabled={!ready} onClick={() => void runImport()}>
          Nhập {toWrite} thẻ
        </Button>
      </div>
    </div>
  )
}
