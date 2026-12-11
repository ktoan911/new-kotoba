import { useId, useState, type FormEvent } from 'react'
import { flushSync } from 'react-dom'
import { getDb } from '../../db/db'
import { addTags, deleteNotes, moveNotes, removeTags, resetProgress, restoreSnapshot, setSuspended } from '../../db/notes'
import type { Note } from '../../db/types'
import Button from '../../ui/Button'
import Dialog from '../../ui/Dialog'
import Icon from '../../ui/icons'
import Menu, { type MenuItem } from '../../ui/Menu'
import { toast, type ToastOptions } from '../../ui/toast-store'
import type { DeckOption } from './deckActions'

type DialogKind = 'addTag' | 'removeTag' | 'reset' | 'move' | 'delete'
type MoreAction = 'removeTag' | 'unsuspend' | 'reset'

interface BulkBarProps {
  /** The selected notes (only those the filters show). */
  selected: Note[]
  /** Every deck, for "Chuyển tập". */
  decks: DeckOption[]
  /** The deck being shown; it is not offered as a move target. */
  deckId: string
  /** Called after an action has run, to clear the selection. */
  onDone: () => void
  onClear: () => void
}

/** Splits "a, b、c; d" into distinct trimmed tags. */
export function parseTags(text: string): string[] {
  return [
    ...new Set(
      text
        .split(/[,、;，]/)
        .map((t) => t.trim())
        .filter((t) => t !== ''),
    ),
  ]
}

const FAILED = 'Không thực hiện được. Hãy thử lại.'

/** Bulk actions on the selected notes (TK §9 "Kho từ"). */
export default function BulkBar({ selected, decks, deckId, onDone, onClear }: BulkBarProps) {
  const [dialog, setDialog] = useState<DialogKind>()
  const ids = selected.map((n) => n.id)
  const n = ids.length
  const tagsInSelection = [...new Set(selected.flatMap((note) => note.tags))].sort((a, b) => a.localeCompare(b, 'vi'))

  /** Closes any dialog first (the toast region is inert under a dialog), runs, clears the selection, reports. */
  const run = async <T,>(work: () => Promise<T>, done: ToastOptions | ((result: T) => ToastOptions)) => {
    flushSync(() => setDialog(undefined))
    let result: T
    try {
      result = await work()
    } catch {
      toast.show({ message: FAILED })
      return
    }
    onDone()
    toast.show(typeof done === 'function' ? done(result) : done)
  }

  const d = getDb()
  const suspend = (on: boolean) =>
    run(() => setSuspended(d, ids, on), { message: on ? `Đã tạm ẩn ${n} từ` : `Đã bỏ tạm ẩn ${n} từ` })

  const remove = () =>
    run(
      () => deleteNotes(d, ids),
      (snap) => ({
        message: `Đã xóa ${n} từ`,
        actionLabel: 'Hoàn tác',
        // The bulk bar (and its Xóa button, the dialog's opener) goes with the selection.
        focusAction: true,
        onAction: () => {
          restoreSnapshot(d, snap).catch(() =>
            toast.show({ message: 'Không hoàn tác được. Hãy thử lại.' }),
          )
        },
      }),
    )

  const close = () => setDialog(undefined)

  const more: MenuItem<MoreAction>[] = [
    { key: 'removeTag', label: 'Bỏ tag', icon: 'close', disabled: tagsInSelection.length === 0 },
    { key: 'unsuspend', label: 'Bỏ tạm ẩn', icon: 'undo' },
    { key: 'reset', label: 'Học lại từ đầu', icon: 'flip' },
  ]

  return (
    <section className="bulk-bar" aria-label="Thao tác với các từ đã chọn">
      <p className="bulk-count">Đã chọn {n} từ</p>
      {/* The everyday actions stay in view; the rarer ones sit in the ⋯ menu, so the bar fits 360 px. */}
      <div className="bulk-actions">
        <Button variant="ghost" className="btn-sm" onClick={() => setDialog('addTag')}>
          Gắn tag
        </Button>
        <Button variant="ghost" className="btn-sm" onClick={() => setDialog('move')}>
          Chuyển tập
        </Button>
        <Button variant="ghost" className="btn-sm" onClick={() => suspend(true)}>
          Tạm ẩn
        </Button>
      </div>
      <Menu
        className="bulk-more"
        up
        buttonLabel="Thao tác khác"
        menuLabel="Thao tác khác"
        items={more}
        onSelect={(key) => (key === 'unsuspend' ? void suspend(false) : setDialog(key))}
      />
      <Button variant="danger" className="btn-sm bulk-delete" onClick={() => setDialog('delete')}>
        <Icon name="trash" />
        Xóa
      </Button>
      <button type="button" className="icon-btn bulk-clear" aria-label="Bỏ chọn" title="Bỏ chọn" onClick={onClear}>
        <Icon name="close" />
      </button>

      {dialog === 'addTag' && (
        <AddTagDialog
          count={n}
          onClose={close}
          onConfirm={(tags) => run(() => addTags(d, ids, tags), { message: `Đã gắn tag cho ${n} từ` })}
        />
      )}
      {dialog === 'removeTag' && (
        <RemoveTagDialog
          count={n}
          tags={tagsInSelection}
          onClose={close}
          onConfirm={(tags) => run(() => removeTags(d, ids, tags), { message: `Đã bỏ tag khỏi ${n} từ` })}
        />
      )}
      {dialog === 'reset' && (
        <Dialog
          open
          title={`Học lại ${n} từ từ đầu?`}
          onClose={close}
          actions={
            <>
              <Button onClick={close}>Hủy</Button>
              <Button
                variant="danger"
                onClick={() => run(() => resetProgress(d, ids), { message: `Đã đặt lại tiến độ của ${n} từ` })}
              >
                Học lại từ đầu
              </Button>
            </>
          }
        >
          <p>Mọi thẻ của các từ này trở về Mới, như chưa học lần nào. Lịch sử ôn vẫn được giữ.</p>
        </Dialog>
      )}
      {dialog === 'move' && (
        <MoveDialog
          count={n}
          decks={decks.filter((x) => x.id !== deckId)}
          onClose={close}
          onConfirm={(target) =>
            run(() => moveNotes(d, ids, target.id), { message: `Đã chuyển ${n} từ sang "${target.path}"` })
          }
        />
      )}
      {dialog === 'delete' && (
        <Dialog
          open
          title={`Xóa ${n} từ?`}
          onClose={close}
          actions={
            <>
              <Button onClick={close}>Hủy</Button>
              <Button variant="danger" onClick={remove}>
                Xóa
              </Button>
            </>
          }
        >
          <p>Các từ bị xóa cùng thẻ và lịch sử ôn. Bạn có thể bấm "Hoàn tác" ngay sau khi xóa.</p>
        </Dialog>
      )}
    </section>
  )
}

interface TagDialogProps {
  count: number
  onClose: () => void
  onConfirm: (tags: string[]) => void
}

function AddTagDialog({ count, onClose, onConfirm }: TagDialogProps) {
  const formId = useId()
  const [text, setText] = useState('')
  const [error, setError] = useState<string>()

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const tags = parseTags(text)
    if (tags.length === 0) setError('Hãy nhập ít nhất một tag.')
    else onConfirm(tags)
  }

  return (
    <Dialog
      open
      title={`Gắn tag cho ${count} từ`}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>Hủy</Button>
          <Button variant="primary" type="submit" form={formId}>
            Gắn tag
          </Button>
        </>
      }
    >
      <form id={formId} className="form" onSubmit={submit} noValidate>
        <label className="field">
          <span className="field-label">Tag (ngăn bằng dấu phẩy)</span>
          <input className="input" value={text} onChange={(e) => setText(e.target.value)} />
        </label>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
      </form>
    </Dialog>
  )
}

function RemoveTagDialog({ count, tags, onClose, onConfirm }: TagDialogProps & { tags: string[] }) {
  const [chosen, setChosen] = useState<string[]>([])
  const toggle = (tag: string, on: boolean) => setChosen((c) => (on ? [...c, tag] : c.filter((t) => t !== tag)))

  return (
    <Dialog
      open
      title={`Bỏ tag khỏi ${count} từ`}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>Hủy</Button>
          <Button variant="primary" onClick={() => onConfirm(chosen)} disabled={chosen.length === 0}>
            Bỏ tag
          </Button>
        </>
      }
    >
      <fieldset className="field choices">
        <legend className="field-label">Chọn tag cần bỏ</legend>
        {tags.map((t) => (
          <label key={t} className="choice">
            <input type="checkbox" checked={chosen.includes(t)} onChange={(e) => toggle(t, e.target.checked)} />
            {t}
          </label>
        ))}
      </fieldset>
    </Dialog>
  )
}

interface MoveDialogProps {
  count: number
  decks: DeckOption[]
  onClose: () => void
  onConfirm: (target: DeckOption) => void
}

function MoveDialog({ count, decks, onClose, onConfirm }: MoveDialogProps) {
  const [targetId, setTargetId] = useState('')
  const target = decks.find((x) => x.id === targetId)

  return (
    <Dialog
      open
      title={`Chuyển ${count} từ sang tập khác`}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>Hủy</Button>
          <Button variant="primary" onClick={() => target && onConfirm(target)} disabled={!target}>
            Chuyển
          </Button>
        </>
      }
    >
      <label className="field">
        <span className="field-label">Tập đích</span>
        <select className="input" value={targetId} onChange={(e) => setTargetId(e.target.value)}>
          <option value="">— Chọn tập —</option>
          {decks.map((x) => (
            <option key={x.id} value={x.id}>
              {x.path}
            </option>
          ))}
        </select>
      </label>
      <p className="field-hint">Thẻ và tiến độ học đi theo từ.</p>
    </Dialog>
  )
}
