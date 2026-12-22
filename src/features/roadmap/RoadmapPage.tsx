import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { readAiConfig, useAiReady } from '../../ai/config'
import { getDb } from '../../db/db'
import { ensurePlanned, setRoadmapOptions } from '../../db/roadmap'
import { saveSettings } from '../../db/settings'
import { useNow, useSettings } from '../../hooks/useLiveQuery'
import { useOnline } from '../../hooks/useOnline'
import { BATCH_MAX, BATCH_MIN, rung, RUNG_TEXT, sessionsLeft, type Rung } from '../../lib/roadmap'
import Button from '../../ui/Button'
import Icon from '../../ui/icons'
import { toast } from '../../ui/toast-store'
import { KIND_TEXT, RoadmapSteps, useRoadmap, useRoadmapScope } from './RoadmapPanel'
import './roadmap.css'

const RUNGS: Rung[] = ['chua_hoc', 'da_hoc', 'da_dat_cau', 'da_noi', 'nho_lau']

const SHORT_KIND = { hoc: 'Học', luyen: 'Luyện', on_bu: 'Ôn bù' } as const

/** "2026-12-22" → "22/12". */
const shortDay = (key: string) => {
  const [, m, d] = key.split('-')
  return `${Number(d)}/${Number(m)}`
}

/**
 * Lộ trình học of one deck (`/lo-trinh/:deckId`): today's plan, how far every word has come, the days so far,
 * the plan's settings, and why it is built this way.
 */
export default function RoadmapPage() {
  const { deckId = '' } = useParams()
  const navigate = useNavigate()
  const settings = useSettings()
  const now = useNow()
  const data = useRoadmap(deckId, settings)
  const scope = useRoadmapScope(settings)
  // Studied and following a plan, but today is not planned yet: plan it here (as Học would).
  const needsPlan = !!data?.active && !data.plan && scope?.deckId === deckId
  useEffect(() => {
    if (needsPlan && settings) void ensurePlanned(getDb(), deckId, Date.now(), settings, readAiConfig() !== null).catch(() => {})
  }, [needsPlan, deckId, settings])
  const aiReady = useAiReady()
  const online = useOnline()
  const practice = aiReady && online
  const [batchText, setBatchText] = useState<string>()
  const [error, setError] = useState<string>()

  if (data === undefined || !settings || !scope) {
    return (
      <p className="loading" role="status">
        Đang tải…
      </p>
    )
  }
  if (data === null) {
    return (
      <div className="page roadmap-page">
        <p>Không tìm thấy tập này.</p>
        <Link to="/decks">Về Kho từ</Link>
      </div>
    )
  }

  const { deck } = data
  const started = !deck.roadmap?.off
  const starredOnly = deck.starredOnlyUntil !== undefined && deck.starredOnlyUntil > now
  const counts = new Map<Rung, number>(RUNGS.map((r) => [r, 0]))
  for (const w of data.words) counts.set(rung(w), counts.get(rung(w))! + 1)
  const newLeft = counts.get('chua_hoc')!
  const total = data.words.length
  const left = sessionsLeft(newLeft, data.batch)
  const history = (deck.roadmap?.days ?? []).slice(-14)
  const studied = scope.deckId === deck.id

  const start = async (off: boolean) => {
    try {
      await setRoadmapOptions(getDb(), deck.id, { off })
      if (!off) await ensurePlanned(getDb(), deck.id, Date.now(), settings, aiReady)
      toast.show({ message: off ? `Đã tắt lộ trình của tập "${deck.name}"` : `Đã bật lộ trình cho tập "${deck.name}"` })
    } catch {
      toast.show({ message: 'Không lưu được. Hãy thử lại.' })
    }
  }

  const saveBatch = async (e: FormEvent) => {
    e.preventDefault()
    const text = (batchText ?? '').trim()
    const n = Number(text)
    if (!/^\d{1,2}$/.test(text) || n < BATCH_MIN || n > BATCH_MAX) {
      setError(`Hãy nhập số từ ${BATCH_MIN} đến ${BATCH_MAX}.`)
      return
    }
    try {
      await setRoadmapOptions(getDb(), deck.id, { batch: n })
      setError(undefined)
      setBatchText(undefined)
      toast.show({ message: `Từ buổi học sau: ${n} từ mới mỗi buổi` })
    } catch {
      setError('Không lưu được. Hãy thử lại.')
    }
  }

  const studyThis = async () => {
    try {
      await saveSettings(getDb(), { selectedDeckIds: [deck.id] })
      navigate('/')
    } catch {
      toast.show({ message: 'Không chọn được tập. Hãy thử lại.' })
    }
  }

  let today
  if (!started) {
    today = (
      <>
        <p>Lộ trình của tập này đang tắt. Khi bật, mỗi ngày bạn biết rõ cần làm gì với tập này.</p>
        <Button variant="primary" onClick={() => start(false)}>
          Bật lại lộ trình
        </Button>
      </>
    )
  } else if (starredOnly) {
    today = <p>Tập đang ở chế độ "Chỉ học từ gắn sao": lộ trình tạm dừng đến khi hết chế độ đó.</p>
  } else if (!studied) {
    today = (
      <>
        <p>
          Lộ trình chạy khi bạn chỉ chọn <strong>một</strong> tập này để học. Chọn từ hai tập trở lên thì Học dùng giới
          hạn thường.
        </p>
        <Button variant="primary" className="btn-sm" onClick={studyThis}>
          Chọn tập này để học
        </Button>
      </>
    )
  } else if (data.plan) {
    today = (
      <>
        <p className="roadmap-kind">
          <strong>
            Buổi {data.dayNumber} · {KIND_TEXT[data.plan.kind]}
          </strong>
        </p>
        <p className="roadmap-reason">{data.plan.reason}</p>
        <RoadmapSteps data={data} steps={data.steps} practice={practice} />
        {data.plan.done && <p className="roadmap-done">Đã xong lộ trình hôm nay.</p>}
      </>
    )
  } else {
    today = <p>Đang lên kế hoạch hôm nay…</p>
  }

  return (
    <div className="page roadmap-page">
      <header className="page-head">
        <div className="page-head-text">
          <Link to={`/decks/${deck.id}`} className="roadmap-back">
            <Icon name="prev" size={16} /> {deck.name}
          </Link>
          <h1 className="page-title">Lộ trình học</h1>
          <p className="page-sub">
            {total} từ · {newLeft > 0 ? `còn ${newLeft} từ chưa học, khoảng ${left} buổi nữa` : 'đã học hết từ mới'}
          </p>
        </div>
        <div className="page-head-actions">
          {started && !studied && (
            <Button variant="primary" className="btn-sm" onClick={studyThis}>
              Học tập này
            </Button>
          )}
        </div>
      </header>

      <section className="panel" aria-labelledby="roadmap-today">
        <h2 id="roadmap-today">Hôm nay</h2>
        {today}
      </section>

      <section className="panel" aria-labelledby="roadmap-ladder">
        <h2 id="roadmap-ladder">Các từ đang ở đâu</h2>
        <ul className="roadmap-ladder">
          {RUNGS.map((r) => {
            const n = counts.get(r)!
            return (
              <li key={r} className="roadmap-rung">
                <span>{RUNG_TEXT[r]}</span>
                <span className="roadmap-rung-bar" aria-hidden="true">
                  <span className="roadmap-rung-fill" style={{ width: `${total === 0 ? 0 : (100 * n) / total}%` }} />
                </span>
                <span className="roadmap-rung-num">{n}</span>
              </li>
            )
          })}
        </ul>
      </section>

      {history.length > 0 && (
        <section className="panel" aria-labelledby="roadmap-history">
          <h2 id="roadmap-history">Các buổi gần đây</h2>
          <ul className="roadmap-history">
            {history.map((x) => (
              <li key={x.day} data-done={x.done || undefined}>
                {shortDay(x.day)} · {SHORT_KIND[x.kind]}
                {x.done ? ' ✓' : ''}
                <span className="visually-hidden">{x.done ? ' (xong)' : ' (chưa xong)'}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {started && (
        <section className="panel" aria-labelledby="roadmap-settings">
          <h2 id="roadmap-settings">Cài đặt lộ trình</h2>
          <form className="roadmap-settings" onSubmit={saveBatch} noValidate>
            <label className="field">
              <span className="field-label">Từ mới mỗi buổi học</span>
              <input
                className="input input-short"
                inputMode="numeric"
                value={batchText ?? String(data.batch)}
                aria-invalid={error ? true : undefined}
                onChange={(e) => setBatchText(e.target.value)}
              />
            </label>
            <Button type="submit" disabled={batchText === undefined}>
              Lưu
            </Button>
            <Button onClick={() => start(true)}>Tắt lộ trình</Button>
          </form>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
        </section>
      )}

      <section className="panel" aria-labelledby="roadmap-why">
        <h2 id="roadmap-why">Lộ trình hoạt động thế nào</h2>
        <ul className="roadmap-why">
          <li>
            <strong>Mỗi ngày ôn trước.</strong> Thẻ đến hạn luôn là bước đầu: nhớ lại cách quãng (spaced retrieval)
            là cách giữ từ lâu nhất.
          </li>
          <li>
            <strong>Hai buổi học từ mới, một buổi luyện.</strong> Cân bằng giữa học có chủ đích và dùng từ (bốn
            nhánh của Paul Nation): buổi học thêm {data.batch} từ mới, buổi luyện không thêm từ mà đặt câu và nhập vai
            với từ đã học.
          </li>
          <li>
            <strong>Dùng từ, không chỉ nhìn lại.</strong> Từ học hôm trước được đặt câu từ hôm sau; sau hai ngày trở
            lên thì phải tự nhớ ra khi nhập vai. Tự viết và tự nói ra từ giúp nhớ hơn hẳn đọc lại.
          </li>
          <li>
            <strong>Đi theo tiến độ, không theo lịch.</strong> Ngày nào không học thì lộ trình đứng yên; buổi chưa
            học hết thì hôm sau học nốt đúng các từ đó; nghỉ lâu mà dồn nhiều thẻ thì có buổi ôn bù, chưa thêm từ.
            Nếu có quá nhiều từ đã học mà chưa dùng, lộ trình chèn buổi luyện.
          </li>
          <li>
            <strong>Chỉ khi học một tập.</strong> Chọn từ hai tập trở lên thì không có lộ trình. Muốn học nhiều tập
            theo một lộ trình, hãy gom chúng thành một tập ("Gom nhiều tập" trong Kho từ).
          </li>
        </ul>
      </section>
    </div>
  )
}
