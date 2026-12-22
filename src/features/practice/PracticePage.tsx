import { useEffect, useId, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAiReady } from '../../ai/config'
import { getDb } from '../../db/db'
import type { Note } from '../../db/types'
import { useOnline } from '../../hooks/useOnline'
import { TARGETS_MAX } from '../../ai/tasks'
import { LinkButton } from '../../ui/Button'
import EmptyState from '../../ui/EmptyState'
import Icon from '../../ui/icons'
import RoleplayPractice from './RoleplayPractice'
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

type Mode = 'roleplay' | 'sentence'

const MODES: { value: Mode; label: string }[] = [
  { value: 'roleplay', label: 'Nhập vai' },
  { value: 'sentence', label: 'Đặt câu' },
]

/**
 * Luyện giao tiếp, a sub-screen of Học: Nhập vai gets a real task done with a character (role card, talk,
 * debrief, another round); Đặt câu checks one sentence, optionally in a situation made for each of today's new
 * words. Both stay mounted, so switching keeps what was typed. Without an AI key it only offers to set one up.
 */
export default function PracticePage() {
  const ready = useAiReady()
  const online = useOnline()
  const words = useTargetWords()
  const [params] = useSearchParams()
  // "Đặt câu với từ vừa học" (?words=) opens Đặt câu; the link in Học opens Nhập vai; Lộ trình says which
  // (?mode=roleplay&words= gives Nhập vai its words).
  const asked = params.get('mode')
  const roleplayWords = asked === 'roleplay' ? words : undefined
  const [mode, setMode] = useState<Mode>(asked === 'roleplay' ? 'roleplay' : asked === 'sentence' || params.has('words') ? 'sentence' : 'roleplay')
  const name = useId()

  return (
    <div className="page practice-page">
      <Link className="practice-back" to="/">
        <Icon name="prev" />
        Học
      </Link>
      <header className="page-head">
        <div className="page-head-text">
          <h1 className="page-title">Luyện giao tiếp</h1>
          <p className="page-sub">Làm việc thật bằng tiếng Nhật: nhập vai theo tình huống, dùng từ mới trong ngữ cảnh.</p>
        </div>
      </header>
      {!ready ? (
        <EmptyState
          icon="assistant"
          title="Chưa thiết lập trợ lý AI"
          body={<p>Hãy đăng nhập lại để dùng trợ lý AI.</p>}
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
        <>
          <fieldset className="segmented practice-modes">
            <legend className="visually-hidden">Cách luyện</legend>
            <div className="segmented-track">
              {MODES.map((m) => (
                <label key={m.value} className="segment">
                  <input type="radio" name={name} checked={mode === m.value} onChange={() => setMode(m.value)} />
                  {m.label}
                </label>
              ))}
            </div>
          </fieldset>
          <div hidden={mode !== 'roleplay'}>
            <RoleplayPractice online={online} initialWords={roleplayWords} />
          </div>
          <div hidden={mode !== 'sentence'}>
            <SentencePractice initialTargets={roleplayWords ? [] : words} online={online} />
          </div>
        </>
      )}
    </div>
  )
}
