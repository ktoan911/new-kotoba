import { useMemo, useState, type CSSProperties } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { getDb } from '../../db/db'
import { countDecks, updateDeck, type DeckWithCounts } from '../../db/decks'
import { saveSettings, withDefaults } from '../../db/settings'
import type { Settings } from '../../db/types'
import { useLiveQuery, useNow } from '../../hooks/useLiveQuery'
import { subtreeIds } from '../../lib/decks'
import Button, { LinkButton } from '../../ui/Button'
import EmptyState from '../../ui/EmptyState'
import Icon from '../../ui/icons'
import { toast } from '../../ui/toast-store'
import { deckOptions, deckTreeIds, exportDeck, exportSeenWords } from './deckActions'
import {
  DeckFormDialog,
  DeleteDeckDialog,
  GatherDecksDialog,
  MergeDeckDialog,
  NewPerDayDialog,
  StarredDialog,
  starredOnlyLastDay,
} from './DeckDialogs'
import type { DeckAction } from './DeckMenu'
import DeckTree from './DeckTree'
import NoteTable from './NoteTable'
import './deck.css'

/** Decks with their counts; every read starts before the first await, so the live query observes them all. */
function loadDecks(): Promise<DeckWithCounts[]> {
  const d = getDb()
  return Promise.all([d.meta.get('settings'), d.decks.toArray(), d.notes.toArray(), d.cards.toArray()]).then(
    ([row, decks, notes, cards]) =>
      countDecks(decks, notes, cards, withDefaults(row?.value as Partial<Settings> | undefined), Date.now()),
  )
}

const numberFormat = new Intl.NumberFormat('vi-VN')

type DialogState =
  | { kind: 'create' | 'gather' }
  | { kind: 'edit' | 'newPerDay' | 'merge' | 'delete' | 'starred'; deck: DeckWithCounts }

/**
 * Kho từ (TK §9, §6.4): the deck column and the word table of the chosen deck. Side by side from 768 px;
 * on phones the deck list is the first screen and `/decks/:id` shows the table with a way back.
 */
export default function DecksPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const decks = useLiveQuery(loadDecks, [])
  const [dialog, setDialog] = useState<DialogState>()
  const [deckQuery, setDeckQuery] = useState('')
  const now = useNow()

  const current = id === undefined ? undefined : decks?.find((x) => x.id === id)
  const options = useMemo(() => (decks ? deckOptions(decks) : []), [decks])
  const treeIds = useMemo(() => (decks && current ? [...deckTreeIds(decks, current.id)] : []), [decks, current])

  const study = async (deck: DeckWithCounts) => {
    try {
      await saveSettings(getDb(), { selectedDeckIds: [deck.id] })
      navigate('/')
    } catch {
      toast.show({ message: 'Không chọn được tập để học. Hãy thử lại.' })
    }
  }

  const onDeckAction = async (deck: DeckWithCounts, action: DeckAction) => {
    switch (action) {
      case 'roadmap':
        navigate(`/lo-trinh/${deck.id}`)
        return
      case 'edit':
      case 'newPerDay':
      case 'merge':
      case 'delete':
        setDialog({ kind: action, deck })
        return
      case 'import':
        navigate(`/import?deck=${deck.id}`)
        return
      case 'archive':
        try {
          await updateDeck(getDb(), deck.id, { archived: !deck.archived })
          toast.show({ message: deck.archived ? `Đã bỏ lưu trữ tập "${deck.name}"` : `Đã lưu trữ tập "${deck.name}"` })
        } catch {
          toast.show({ message: 'Không lưu được thay đổi. Hãy thử lại.' })
        }
        return
      case 'exportTsv':
        try {
          await exportDeck(getDb(), deck.id)
        } catch {
          toast.show({ message: 'Không xuất được tập. Hãy thử lại.' })
        }
        return
      case 'exportSeen':
        try {
          const n = await exportSeenWords(getDb(), deck.id)
          toast.show({ message: n === 0 ? `Tập "${deck.name}" chưa có từ nào đã học.` : `Đã xuất ${n} từ đã học của tập "${deck.name}".` })
        } catch {
          toast.show({ message: 'Không xuất được danh sách từ. Hãy thử lại.' })
        }
        return
    }
  }

  const closeDialog = () => setDialog(undefined)

  if (!decks) {
    return (
      <p className="loading" role="status">
        Đang tải…
      </p>
    )
  }

  const create = () => setDialog({ kind: 'create' })
  const deckParam = current ? `?deck=${current.id}` : ''
  const ids = new Set(decks.map((x) => x.id))
  // Counts include subdecks, so the roots add up to the whole store.
  const roots = decks.filter((x) => x.parentId === undefined || !ids.has(x.parentId))
  const totalNotes = roots.reduce((sum, x) => sum + x.noteCount, 0)
  const totalLearnt = roots.reduce((sum, x) => sum + x.learntCount, 0)

  return (
    <div className="page decks-page" data-view={id === undefined ? 'list' : 'table'}>
      <header className="page-head decks-head">
        <Link to="/decks" className="deck-back">
          <Icon name="prev" />
          Các tập
        </Link>
        <div className="page-head-text">
          <h1 className="page-title">Kho từ</h1>
          {decks.length > 0 && (
            <p className="page-sub">
              {numberFormat.format(decks.length)} tập · {numberFormat.format(totalNotes)} từ · đã học {numberFormat.format(totalLearnt)}
            </p>
          )}
        </div>
        <div className="page-head-actions">
          <LinkButton variant="primary" className="btn-sm" to={`/import${deckParam}`}>
            <Icon name="upload" />
            Nhập thẻ
          </LinkButton>
          {decks.length > 0 && (
            // In a deck, cards are added in the deck's card editor, at its empty last row.
            <LinkButton className="btn-sm" to={current ? `/decks/${current.id}/edit?add` : '/notes/new'}>
              <Icon name="plus" />
              Thêm thẻ
            </LinkButton>
          )}
          {decks.filter((x) => !x.archived).length >= 2 && (
            <Button className="btn-sm" onClick={() => setDialog({ kind: 'gather' })}>
              <Icon name="decks" />
              Gom nhiều tập
            </Button>
          )}
        </div>
      </header>
      {decks.length === 0 ? (
        <EmptyState
          icon="decks"
          title="Chưa có tập nào"
          body={<p>Nhập danh sách từ có sẵn (dán văn bản hoặc chọn tệp), hoặc tạo một tập trống rồi thêm từng thẻ.</p>}
          actions={
            <Button variant="primary" onClick={create}>
              <Icon name="plus" />
              Tạo tập mới
            </Button>
          }
        />
      ) : (
        <div className="decks-layout">
          <aside className="decks-side">
            <label className="search-field deck-search">
              <span className="visually-hidden">Tìm tập</span>
              <Icon name="search" />
              <input
                type="search"
                className="input"
                placeholder="Tìm tập"
                value={deckQuery}
                onChange={(e) => setDeckQuery(e.target.value)}
              />
            </label>
            <DeckTree
              decks={decks}
              selectedId={id}
              query={deckQuery}
              onStudy={study}
              onAction={onDeckAction}
              onCreate={create}
            />
          </aside>
          <section className="decks-main" aria-label={current ? `Tập ${current.path}` : 'Các từ'}>
            {current ? (
              <>
                <header className="deck-head" style={current.color ? ({ '--deck-color': current.color } as CSSProperties) : undefined}>
                  <span className="deck-head-bar" aria-hidden="true" />
                  <div className="deck-head-text">
                    <h2 className="deck-title">{current.name}</h2>
                    {current.path !== current.name && <p className="deck-sub">{current.path}</p>}
                    <p className="deck-sub">
                      Đã học {numberFormat.format(current.learntCount)}/{numberFormat.format(current.noteCount)} từ
                    </p>
                    {current.description && <p className="deck-sub">{current.description}</p>}
                    {current.starredOnlyUntil !== undefined && current.starredOnlyUntil > now && (
                      <p className="deck-sub deck-starred-only">
                        <Icon name="star" />
                        Chỉ học từ gắn sao đến hết ngày {starredOnlyLastDay(current.starredOnlyUntil)}
                      </p>
                    )}
                  </div>
                  <div className="deck-head-actions">
                    <Button className="btn-sm" onClick={() => setDialog({ kind: 'starred', deck: current })}>
                      <Icon name="star" />
                      Gắn sao{current.starredCount > 0 ? ` (${numberFormat.format(current.starredCount)})` : ''}
                    </Button>
                    <LinkButton className="btn-sm" to={`/decks/${current.id}/edit`}>
                      <Icon name="edit" />
                      Sửa thẻ
                    </LinkButton>
                  </div>
                </header>
                <NoteTable key={current.id} deckId={current.id} deckIds={treeIds} decks={options} />
              </>
            ) : (
              <div className="decks-hint">
                <Icon name="decks" size={40} />
                <p>Chọn một tập để xem các từ.</p>
              </div>
            )}
          </section>
        </div>
      )}

      {dialog?.kind === 'create' && (
        <DeckFormDialog decks={decks} onClose={closeDialog} onSaved={(newId) => navigate(`/decks/${newId}`)} />
      )}
      {dialog?.kind === 'gather' && (
        <GatherDecksDialog decks={decks} onClose={closeDialog} onGathered={(newId) => navigate(`/decks/${newId}`)} />
      )}
      {dialog?.kind === 'edit' && <DeckFormDialog deck={dialog.deck} decks={decks} onClose={closeDialog} />}
      {dialog?.kind === 'starred' && (
        <StarredDialog deck={decks.find((x) => x.id === dialog.deck.id) ?? dialog.deck} onClose={closeDialog} />
      )}
      {dialog?.kind === 'newPerDay' && <NewPerDayDialog deck={dialog.deck} onClose={closeDialog} />}
      {dialog?.kind === 'merge' && (
        <MergeDeckDialog
          deck={dialog.deck}
          decks={decks}
          onClose={closeDialog}
          onMerged={(targetId) => {
            if (dialog.deck.id === id) navigate(`/decks/${targetId}`, { replace: true })
          }}
        />
      )}
      {dialog?.kind === 'delete' && (
        <DeleteDeckDialog
          deck={dialog.deck}
          decks={decks}
          onClose={closeDialog}
          onDeleted={() => {
            // The shown deck may sit in the deleted subtree.
            const deleted = subtreeIds(decks, [dialog.deck.id], { includeArchived: true })
            if (id !== undefined && deleted.has(id)) navigate('/decks', { replace: true })
          }}
        />
      )}
    </div>
  )
}
