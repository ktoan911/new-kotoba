import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { getDb } from '../../db/db'
import { countDecks, updateDeck, type DeckWithCounts } from '../../db/decks'
import { saveSettings, withDefaults } from '../../db/settings'
import type { Settings } from '../../db/types'
import { useLiveQuery } from '../../hooks/useLiveQuery'
import { subtreeIds } from '../../lib/decks'
import Button, { LinkButton } from '../../ui/Button'
import EmptyState from '../../ui/EmptyState'
import { toast } from '../../ui/toast-store'
import { deckOptions, deckTreeIds, exportDeck } from './deckActions'
import { DeckFormDialog, DeleteDeckDialog, MergeDeckDialog, NewPerDayDialog } from './DeckDialogs'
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

type DialogState =
  | { kind: 'create' }
  | { kind: 'edit' | 'newPerDay' | 'merge' | 'delete'; deck: DeckWithCounts }

/**
 * Kho từ (TK §9, §6.4): the deck column and the word table of the chosen deck. Side by side from 768 px;
 * on phones the deck list is the first screen and `/decks/:id` shows the table with a way back.
 */
export default function DecksPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const decks = useLiveQuery(loadDecks, [])
  const [dialog, setDialog] = useState<DialogState>()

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
      case 'exportJson':
      case 'exportText':
        try {
          await exportDeck(getDb(), deck.id, action === 'exportJson' ? 'json' : 'text')
        } catch {
          toast.show({ message: 'Không xuất được tập. Hãy thử lại.' })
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

  const createButton = (
    <Button variant="primary" onClick={() => setDialog({ kind: 'create' })}>
      Tạo tập mới
    </Button>
  )

  return (
    <div className="page decks-page" data-view={id === undefined ? 'list' : 'table'}>
      <h1 className="page-title decks-title">Kho từ</h1>
      {decks.length === 0 ? (
        <EmptyState
          title="Chưa có tập nào"
          body={<p>Tạo tập đầu tiên, hoặc nhập danh sách từ có sẵn.</p>}
          actions={
            <>
              <LinkButton to="/import">Nhập từ</LinkButton>
              {createButton}
            </>
          }
        />
      ) : (
        <div className="decks-layout">
          <aside className="decks-side">
            <div className="decks-side-head">{createButton}</div>
            <DeckTree decks={decks} selectedId={id} onStudy={study} onAction={onDeckAction} />
          </aside>
          <section className="decks-main" aria-label={current ? `Tập ${current.path}` : 'Các từ'}>
            <Link to="/decks" className="deck-back">
              <span aria-hidden="true">←</span>Các tập
            </Link>
            {current ? (
              <>
                <header className="deck-head">
                  <div className="deck-head-text">
                    <h2 className="deck-title">{current.name}</h2>
                    {current.path !== current.name && <p className="deck-sub">{current.path}</p>}
                    {current.description && <p className="deck-sub">{current.description}</p>}
                  </div>
                  <LinkButton variant="primary" to={`/notes/new?deck=${current.id}`}>
                    Thêm từ
                  </LinkButton>
                </header>
                <NoteTable key={current.id} deckId={current.id} deckIds={treeIds} decks={options} />
              </>
            ) : (
              <p className="decks-hint">Chọn một tập để xem các từ.</p>
            )}
          </section>
        </div>
      )}

      {dialog?.kind === 'create' && (
        <DeckFormDialog decks={decks} onClose={closeDialog} onSaved={(newId) => navigate(`/decks/${newId}`)} />
      )}
      {dialog?.kind === 'edit' && <DeckFormDialog deck={dialog.deck} decks={decks} onClose={closeDialog} />}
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
