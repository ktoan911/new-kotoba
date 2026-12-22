import { useId, useState, type FormEvent } from 'react'
import { flushSync } from 'react-dom'
import { getDb } from '../../db/db'
import { createDeck, deleteDeck, gatherDecks, mergeDecks, updateDeck, type DeckWithCounts } from '../../db/decks'
import { clearStars, setStarredOnly } from '../../db/starred'
import { useNow, useSettings } from '../../hooks/useLiveQuery'
import { subtreeIds } from '../../lib/decks'
import { formatDate } from '../../lib/format'
import { STARRED_DAYS } from '../../lib/starred'
import Button, { LinkButton } from '../../ui/Button'
import Dialog from '../../ui/Dialog'
import Icon from '../../ui/icons'
import { toast } from '../../ui/toast-store'

/** Deck dialogs of Kho từ (TK §9 "Kho từ", "Xóa tập"). Each one does its own write and reports errors inline. */

/** Preset deck colours (stored data, shown as swatches). */
const DECK_COLORS = [
  { value: '#1d2f57', name: 'Chàm' },
  { value: '#cf3b26', name: 'Đỏ son' },
  { value: '#1e7a46', name: 'Xanh lá' },
  { value: '#b07800', name: 'Hổ phách' },
  { value: '#6b4fa0', name: 'Tím' },
  { value: '#55585f', name: 'Xám' },
]

const sortByPath = (decks: DeckWithCounts[]) =>
  [...decks].sort((a, b) => a.path.localeCompare(b.path, 'vi', { numeric: true }))

/** The deck and every deck under it, archived ones included (what a delete or a cycle check covers). */
const wholeTree = (decks: DeckWithCounts[], id: string) => subtreeIds(decks, [id], { includeArchived: true })

const numberFormat = new Intl.NumberFormat('vi-VN')

const errorText = (e: unknown) => (e instanceof Error && e.message ? e.message : 'Đã có lỗi. Hãy thử lại.')

/** Closes the dialog first, so the toast region is no longer inert when the message appears. */
function closeThenToast(onClose: () => void, message: string): void {
  flushSync(onClose)
  toast.show({ message })
}

function FormError({ message }: { message?: string }) {
  if (!message) return null
  return (
    <p className="form-error" role="alert">
      {message}
    </p>
  )
}

interface DeckFormDialogProps {
  /** The deck to edit; without it the dialog creates a deck. */
  deck?: DeckWithCounts
  decks: DeckWithCounts[]
  onClose: () => void
  /** Called with the deck's id after a successful save. */
  onSaved?: (id: string) => void
}

/** "Tạo tập mới" and "Đổi tên, mô tả, màu": name, parent, description and colour. */
export function DeckFormDialog({ deck, decks, onClose, onSaved }: DeckFormDialogProps) {
  const formId = useId()
  const [name, setName] = useState(deck?.name ?? '')
  const [parentId, setParentId] = useState(deck?.parentId ?? '')
  const [description, setDescription] = useState(deck?.description ?? '')
  const [color, setColor] = useState(deck?.color ?? '')
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)

  // A deck cannot move under itself or one of its subdecks.
  const blocked = deck ? wholeTree(decks, deck.id) : new Set<string>()
  const parents = sortByPath(decks.filter((x) => !blocked.has(x.id)))
  const colors = color && !DECK_COLORS.some((c) => c.value === color) ? [...DECK_COLORS, { value: color, name: 'Màu hiện tại' }] : DECK_COLORS

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (name.trim() === '') {
      setError('Hãy nhập tên tập.')
      return
    }
    setBusy(true)
    const fields = {
      name,
      parentId: parentId || undefined,
      description: description.trim() || undefined,
      color: color || undefined,
    }
    try {
      let id: string
      if (deck) {
        await updateDeck(getDb(), deck.id, fields)
        id = deck.id
      } else {
        id = (await createDeck(getDb(), fields)).id
      }
      closeThenToast(onClose, deck ? `Đã lưu tập "${name.trim()}"` : `Đã tạo tập "${name.trim()}"`)
      onSaved?.(id)
    } catch (err) {
      setError(errorText(err))
      setBusy(false)
    }
  }

  return (
    <Dialog
      open
      title={deck ? `Sửa tập "${deck.name}"` : 'Tạo tập mới'}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>Hủy</Button>
          <Button variant="primary" type="submit" form={formId} disabled={busy}>
            {deck ? 'Lưu' : 'Tạo tập'}
          </Button>
        </>
      }
    >
      <form id={formId} className="form" onSubmit={submit} noValidate>
        <label className="field">
          <span className="field-label">Tên tập</span>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="field">
          <span className="field-label">Tập cha</span>
          <select className="input" value={parentId} onChange={(e) => setParentId(e.target.value)}>
            <option value="">Không có (tập gốc)</option>
            {parents.map((p) => (
              <option key={p.id} value={p.id}>
                {p.path}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Mô tả</span>
          <textarea className="input" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
        </label>
        <fieldset className="field swatches">
          <legend className="field-label">Màu</legend>
          <label className="swatch">
            <input type="radio" name={`${formId}-color`} checked={color === ''} onChange={() => setColor('')} />
            <span className="swatch-dot swatch-none" aria-hidden="true" />
            <span>Không màu</span>
          </label>
          {colors.map((c) => (
            <label key={c.value} className="swatch">
              <input type="radio" name={`${formId}-color`} checked={color === c.value} onChange={() => setColor(c.value)} />
              <span className="swatch-dot" style={{ background: c.value }} aria-hidden="true" />
              <span>{c.name}</span>
            </label>
          ))}
        </fieldset>
        <FormError message={error} />
      </form>
    </Dialog>
  )
}

/** "Từ mới mỗi ngày" of one deck; empty goes back to the global setting. */
export function NewPerDayDialog({ deck, onClose }: { deck: DeckWithCounts; onClose: () => void }) {
  const formId = useId()
  const hintId = useId()
  const settings = useSettings()
  const [value, setValue] = useState(deck.newPerDay === undefined ? '' : String(deck.newPerDay))
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const text = value.trim()
    if (text !== '' && !/^\d{1,3}$/.test(text)) {
      setError('Hãy nhập số nguyên từ 0 đến 999, hoặc để trống.')
      return
    }
    setBusy(true)
    try {
      await updateDeck(getDb(), deck.id, { newPerDay: text === '' ? undefined : Number(text) })
      closeThenToast(onClose, `Đã lưu số từ mới mỗi ngày của tập "${deck.name}"`)
    } catch (err) {
      setError(errorText(err))
      setBusy(false)
    }
  }

  return (
    <Dialog
      open
      title={`Từ mới mỗi ngày — ${deck.name}`}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>Hủy</Button>
          <Button variant="primary" type="submit" form={formId} disabled={busy}>
            Lưu
          </Button>
        </>
      }
    >
      <form id={formId} className="form" onSubmit={submit} noValidate>
        <label className="field">
          <span className="field-label">Số từ mới mỗi ngày</span>
          <input
            className="input input-short"
            inputMode="numeric"
            value={value}
            aria-describedby={hintId}
            aria-invalid={error ? true : undefined}
            onChange={(e) => setValue(e.target.value)}
          />
        </label>
        <p id={hintId} className="field-hint">
          Để trống để dùng cài đặt chung{settings ? ` (${settings.newPerDay} từ)` : ''}. Giới hạn chung vẫn luôn áp dụng.
        </p>
        <FormError message={error} />
      </form>
    </Dialog>
  )
}

interface MergeDeckDialogProps {
  deck: DeckWithCounts
  decks: DeckWithCounts[]
  onClose: () => void
  onMerged?: (targetId: string) => void
}

/** "Gộp vào…": the deck's words and subdecks move to the target, then the deck is deleted. */
export function MergeDeckDialog({ deck, decks, onClose, onMerged }: MergeDeckDialogProps) {
  const [targetId, setTargetId] = useState('')
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const targets = sortByPath(decks.filter((x) => x.id !== deck.id))

  const merge = async () => {
    const target = targets.find((x) => x.id === targetId)
    if (!target) return
    setBusy(true)
    try {
      await mergeDecks(getDb(), deck.id, target.id)
      closeThenToast(onClose, `Đã gộp tập "${deck.name}" vào "${target.path}"`)
      onMerged?.(target.id)
    } catch (err) {
      setError(errorText(err))
      setBusy(false)
    }
  }

  return (
    <Dialog
      open
      title={`Gộp tập "${deck.name}" vào…`}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>Hủy</Button>
          <Button variant="primary" onClick={merge} disabled={targetId === '' || busy}>
            Gộp
          </Button>
        </>
      }
    >
      <p>
        Các từ và tập con của "{deck.name}" chuyển sang tập đích, rồi tập "{deck.name}" bị xóa. Tiến độ học được giữ
        nguyên.
      </p>
      <label className="field">
        <span className="field-label">Tập đích</span>
        <select className="input" value={targetId} onChange={(e) => setTargetId(e.target.value)}>
          <option value="">— Chọn tập —</option>
          {targets.map((t) => (
            <option key={t.id} value={t.id}>
              {t.path}
            </option>
          ))}
        </select>
      </label>
      <FormError message={error} />
    </Dialog>
  )
}

interface DeleteDeckDialogProps {
  deck: DeckWithCounts
  decks: DeckWithCounts[]
  onClose: () => void
  onDeleted?: () => void
}

/** "Xóa tập": delete the words too, or move them to another deck; subdecks follow the same choice. */
export function DeleteDeckDialog({ deck, decks, onClose, onDeleted }: DeleteDeckDialogProps) {
  const name = useId()
  const selectId = useId()
  const [mode, setMode] = useState<'delete' | 'move'>()
  const [targetId, setTargetId] = useState('')
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)

  const tree = wholeTree(decks, deck.id)
  const hasSubdecks = tree.size > 1
  const targets = sortByPath(decks.filter((x) => !tree.has(x.id)))
  const ready = mode === 'delete' || (mode === 'move' && targetId !== '')

  const confirm = async () => {
    if (!ready) return
    setBusy(true)
    try {
      await deleteDeck(getDb(), deck.id, mode === 'move' ? { mode, targetId } : { mode: 'delete' })
      closeThenToast(onClose, `Đã xóa tập "${deck.name}"`)
      onDeleted?.()
    } catch (err) {
      setError(errorText(err))
      setBusy(false)
    }
  }

  return (
    <Dialog
      open
      title={`Xóa tập "${deck.name}"?`}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>Hủy</Button>
          <Button variant="danger" onClick={confirm} disabled={!ready || busy}>
            Xác nhận
          </Button>
        </>
      }
    >
      {hasSubdecks && <p>Các tập con của "{deck.name}" cũng bị xóa theo cùng lựa chọn.</p>}
      <fieldset className="field choices">
        <legend className="field-label">Các từ trong tập</legend>
        <label className="choice">
          <input
            type="radio"
            name={name}
            checked={mode === 'delete'}
            aria-describedby={`${name}-delete`}
            onChange={() => setMode('delete')}
          />
          Xóa luôn các từ
        </label>
        <p id={`${name}-delete`} className="field-hint choice-hint">
          Xóa cả thẻ và lịch sử ôn của các từ.
        </p>
        <label className="choice">
          <input
            type="radio"
            name={name}
            checked={mode === 'move'}
            aria-describedby={`${name}-move`}
            onChange={() => setMode('move')}
          />
          Chuyển các từ sang tập…
        </label>
        <p id={`${name}-move`} className="field-hint choice-hint">
          Thẻ và lịch sử ôn được giữ nguyên.
        </p>
      </fieldset>
      {mode === 'move' && (
        <div className="field">
          <label className="field-label" htmlFor={selectId}>
            Tập nhận các từ
          </label>
          <select id={selectId} className="input" value={targetId} onChange={(e) => setTargetId(e.target.value)}>
            <option value="">— Chọn tập —</option>
            {targets.map((t) => (
              <option key={t.id} value={t.id}>
                {t.path}
              </option>
            ))}
          </select>
          {targets.length === 0 && <p className="field-hint">Chưa có tập nào khác để nhận các từ.</p>}
        </div>
      )}
      <FormError message={error} />
    </Dialog>
  )
}

/** Last study day of "Chỉ học từ gắn sao": the mode ends at the start of the day after. */
export const starredOnlyLastDay = (until: number) => formatDate(until - 1)

/**
 * "Từ gắn sao": how many words of the deck carry a star, "Chỉ học từ gắn sao" for a number of study days
 * (or off), Lật thẻ with the starred cards, and taking every star off.
 */
export function StarredDialog({ deck, onClose }: { deck: DeckWithCounts; onClose: () => void }) {
  const formId = useId()
  const [days, setDays] = useState<number>(3)
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const now = useNow()
  const active = deck.starredOnlyUntil !== undefined && deck.starredOnlyUntil > now
  const count = deck.starredCount

  const run = async (write: () => Promise<void>, message: string) => {
    setBusy(true)
    try {
      await write()
      closeThenToast(onClose, message)
    } catch (err) {
      setError(errorText(err))
      setBusy(false)
    }
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    void run(() => setStarredOnly(getDb(), deck.id, days), `Tập "${deck.name}" chỉ học từ gắn sao trong ${days} ngày`)
  }

  return (
    <Dialog
      open
      title={`Từ gắn sao — ${deck.name}`}
      onClose={onClose}
      actions={
        active ? (
          <>
            <Button onClick={onClose}>Đóng</Button>
            <Button
              variant="primary"
              disabled={busy}
              onClick={() => void run(() => setStarredOnly(getDb(), deck.id, null), `Tập "${deck.name}" học lại mọi từ`)}
            >
              Học lại mọi từ
            </Button>
          </>
        ) : (
          <>
            <Button onClick={onClose}>Hủy</Button>
            <Button variant="primary" type="submit" form={formId} disabled={busy || count === 0}>
              Chỉ học từ gắn sao
            </Button>
          </>
        )
      }
    >
      <div className="form">
        <p>
          {count === 0
            ? 'Tập này chưa có từ nào gắn sao. Bấm ☆ ở góc thẻ khi học hoặc lật thẻ để gắn sao những từ chưa thuộc.'
            : `Tập này có ${numberFormat.format(count)} từ gắn sao.`}
        </p>
        {active ? (
          <p className="settings-status" role="status">
            Đang chỉ học từ gắn sao đến hết ngày {starredOnlyLastDay(deck.starredOnlyUntil!)}. Các từ khác của tập
            tạm dừng, các tập khác không đổi.
          </p>
        ) : (
          <form id={formId} onSubmit={submit} noValidate>
            <div className="field">
              <label className="field-label" htmlFor={`${formId}-days`}>
                Chỉ học từ gắn sao trong
              </label>
              <select
                id={`${formId}-days`}
                className="input input-short"
                value={days}
                aria-describedby={`${formId}-hint`}
                onChange={(e) => setDays(Number(e.target.value))}
              >
                {STARRED_DAYS.map((n) => (
                  <option key={n} value={n}>
                    {n === 1 ? '1 ngày (hôm nay)' : `${n} ngày`}
                  </option>
                ))}
              </select>
              <p className="field-hint" id={`${formId}-hint`}>
                Trong những ngày này, Học hôm nay đưa ra mọi từ gắn sao của tập mỗi ngày, kể cả từ chưa đến hạn ôn; Lật thẻ cũng chỉ hiện từ gắn sao. Các từ khác của tập tạm dừng.
              </p>
            </div>
          </form>
        )}
        {count > 0 && (
          <div className="settings-actions">
            <LinkButton className="btn-sm" to={`/flashcards/${deck.id}?starred`}>
              <Icon name="flip" />
              Lật thẻ gắn sao
            </LinkButton>
            <Button
              className="btn-sm"
              variant="ghost"
              disabled={busy}
              onClick={() => void run(() => clearStars(getDb(), deck.id), `Đã bỏ sao mọi từ của tập "${deck.name}"`)}
            >
              Bỏ sao tất cả
            </Button>
          </div>
        )}
        <FormError message={error} />
      </div>
    </Dialog>
  )
}

/**
 * "Gom nhiều tập": several decks into one new deck, either as its subdecks (studying the new deck studies
 * them all, so it can follow one Lộ trình) or merged into it for good.
 */
export function GatherDecksDialog({ decks, onClose, onGathered }: { decks: DeckWithCounts[]; onClose: () => void; onGathered?: (id: string) => void }) {
  const formId = useId()
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set())
  const [name, setName] = useState('')
  const [mode, setMode] = useState<'parent' | 'merge'>('parent')
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const list = sortByPath(decks.filter((x) => !x.archived))

  const toggle = (id: string) =>
    setChosen((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (chosen.size < 2) {
      setError('Hãy chọn ít nhất hai tập.')
      return
    }
    if (!name.trim()) {
      setError('Hãy đặt tên cho tập mới.')
      return
    }
    setBusy(true)
    try {
      const id = await gatherDecks(getDb(), [...chosen], name, mode)
      closeThenToast(onClose, mode === 'parent' ? `Đã gom ${chosen.size} tập vào tập "${name.trim()}"` : `Đã gộp ${chosen.size} tập thành tập "${name.trim()}"`)
      onGathered?.(id)
    } catch (err) {
      setError(errorText(err))
      setBusy(false)
    }
  }

  return (
    <Dialog
      open
      title="Gom nhiều tập thành một"
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>Hủy</Button>
          <Button variant="primary" type="submit" form={formId} disabled={busy}>
            Gom
          </Button>
        </>
      }
    >
      <form id={formId} className="form gather-dialog" onSubmit={submit} noValidate>
        <fieldset className="field">
          <legend className="field-label">Chọn các tập ({chosen.size} đã chọn)</legend>
          <ul className="gather-list">
            {list.map((x) => (
              <li key={x.id}>
                <label>
                  <input type="checkbox" checked={chosen.has(x.id)} onChange={() => toggle(x.id)} />
                  <span>
                    {x.path} <span className="field-hint">· {numberFormat.format(x.noteCount)} từ</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
        <label className="field">
          <span className="field-label">Tên tập mới</span>
          <input className="input" value={name} maxLength={100} onChange={(e) => setName(e.target.value)} />
        </label>
        <fieldset className="field">
          <legend className="field-label">Cách gom</legend>
          <label className="radio-row">
            <input type="radio" name={`${formId}-mode`} checked={mode === 'parent'} onChange={() => setMode('parent')} />
            <span>Giữ các tập, đặt làm tập con của tập mới (học tập mới là học tất cả)</span>
          </label>
          <label className="radio-row">
            <input type="radio" name={`${formId}-mode`} checked={mode === 'merge'} onChange={() => setMode('merge')} />
            <span>Gộp hẳn: chuyển hết từ sang tập mới rồi xóa các tập cũ</span>
          </label>
        </fieldset>
        <p className="field-hint">Tiến độ học của từng từ được giữ nguyên. Tập mới có thể bật một Lộ trình học chung.</p>
        <FormError message={error} />
      </form>
    </Dialog>
  )
}
