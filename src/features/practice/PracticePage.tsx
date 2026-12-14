import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAiReady } from '../../ai/config'
import { getDb } from '../../db/db'
import type { Note } from '../../db/types'
import { useOnline } from '../../hooks/useOnline'
import { TARGETS_MAX } from '../../ai/tasks'
import { LinkButton } from '../../ui/Button'
import EmptyState from '../../ui/EmptyState'
import Icon from '../../ui/icons'
import SentencePractice from './SentencePractice'
import './practice.css'

/** The target words of `?words=id1,id2`, in that order, skipping ids that no longer exist. */
function useTargetWords(): Note[] | undefined {
  const [params] = useSearchParams()
  const raw = params.get('words') ?? ''
  const [notes, setNotes] = useState<Note[]>()
  useEffect(() => {
    const ids = [...new Set(raw.split(',').filter(Boolean))].slice(0, TARGETS_MAX)
    let live = true
    getDb()
      .notes.bulkGet(ids)
      .then((found) => live && setNotes(found.filter((n): n is Note => n !== undefined)))
      .catch(() => live && setNotes([]))
    return () => {
      live = false
    }
  }, [raw])
  return notes
}

/**
 * Luyện giao tiếp (spec 2026-12-14 §5.2), a sub-screen of Học: Đặt câu sends a typed Japanese sentence for
 * correction, with today's new words as optional targets. Without an AI key it only offers to set one up.
 */
export default function PracticePage() {
  const ready = useAiReady()
  const online = useOnline()
  const words = useTargetWords()

  return (
    <div className="page practice-page">
      <Link className="practice-back" to="/">
        <Icon name="prev" />
        Học
      </Link>
      <header className="page-head">
        <div className="page-head-text">
          <h1 className="page-title">Luyện giao tiếp</h1>
          <p className="page-sub">Tự viết câu tiếng Nhật, trợ lý sửa và giải thích bằng tiếng Việt.</p>
        </div>
      </header>
      {!ready ? (
        <EmptyState
          icon="assistant"
          title="Chưa thiết lập trợ lý AI"
          body={<p>Dán khóa API Groq của bạn ở Cài đặt để luyện đặt câu với trợ lý.</p>}
          actions={
            <>
              <LinkButton variant="primary" to="/settings">
                Thiết lập AI
              </LinkButton>
              <LinkButton to="/">Về Học</LinkButton>
            </>
          }
        />
      ) : words === undefined ? (
        <p className="loading" role="status">
          Đang tải…
        </p>
      ) : (
        <SentencePractice initialTargets={words} online={online} />
      )}
    </div>
  )
}
