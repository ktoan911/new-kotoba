import { useEffect, useState } from 'react'
import { turnTask, type KaiwaTurn } from '../../ai/kaiwa'
import type { RoleCard } from '../../ai/kaiwaScenarios'
import { getDb } from '../../db/db'
import { loadPracticeWords } from '../../db/recentWords'
import type { Note } from '../../db/types'
import Conversation, { type Session } from './kaiwa/Conversation'
import DebriefView from './kaiwa/DebriefView'
import RoleCardView from './kaiwa/RoleCardView'
import ScenarioPicker from './kaiwa/ScenarioPicker'
import { useAiRequest, useKaiwaLevel, useSay } from './kaiwa/shared'
import '../../ui/chat.css'

type Stage =
  | { kind: 'pick' }
  | { kind: 'card'; card: RoleCard; attempt: number; retry?: Session['retry'] }
  | { kind: 'talk'; session: Session }
  | { kind: 'debrief'; session: Session }

/** Steps done so far: what the model says now, never fewer than before (it sees only the recent history). */
const mergeSteps = (before: number[], now: number[]) => [...new Set([...before, ...now])].sort((a, b) => a - b)

/**
 * Nhập vai (Luyện giao tiếp): pick a role card → read it (pre-task) → talk until the task is done or the
 * turns run out → debrief with self-correction, phrases to save as cards, and another round.
 */
export default function RoleplayPractice({ online }: { online: boolean }) {
  const say = useSay()
  const [level, setLevel] = useKaiwaLevel()
  const [words, setWords] = useState<Note[]>()
  const [useWords, setUseWords] = useState(true)
  const [stage, setStage] = useState<Stage>({ kind: 'pick' })
  const ai = useAiRequest()

  useEffect(() => {
    let live = true
    loadPracticeWords(getDb())
      .then((ws) => live && setWords(ws))
      .catch(() => live && setWords([]))
    return () => {
      live = false
    }
  }, [])

  const wordFaces = (ws: Note[]) => ws.map((n) => ({ front: n.front, back: n.back }))

  /** Opens a session on `card`: the partner's first line. */
  const start = (card: RoleCard, sessionWords: Note[], attempt = 1, retry?: Session['retry']) =>
    ai.run(
      () => turnTask({ card, level, words: wordFaces(sessionWords), history: [], retry }),
      (t: KaiwaTurn) =>
        setStage({
          kind: 'talk',
          session: {
            card,
            level,
            words: sessionWords,
            opening: t.replyJa ?? '',
            items: [{ kind: 'partner', ja: t.replyJa ?? '', vi: t.replyVi, kana: t.replyKana }],
            exchanges: [],
            stepsDone: [],
            finished: false,
            hints: t.suggestions,
            attempt,
            retry,
          },
        }),
    )

  /** Sends a line (or a help question in Vietnamese); true when it went through, so the box can be cleared. */
  const send = async (session: Session, line: string): Promise<boolean> => {
    let ok = false
    await ai.run(
      () =>
        turnTask({
          card: session.card,
          level: session.level,
          words: wordFaces(session.words),
          opening: session.opening,
          history: session.exchanges,
          retry: session.retry,
          line,
        }),
      (t: KaiwaTurn) => {
        ok = true
        if (t.replyJa === null) {
          // A help turn: ways to say it; the partner waits.
          setStage({
            kind: 'talk',
            session: { ...session, items: [...session.items, { kind: 'help', asked: line, suggestions: t.suggestions }] },
          })
          return
        }
        setStage({
          kind: 'talk',
          session: {
            ...session,
            items: [
              ...session.items,
              { kind: 'learner', line, coach: t.coach, usedWords: t.usedWords },
              { kind: 'partner', ja: t.replyJa, vi: t.replyVi, kana: t.replyKana },
            ],
            exchanges: [...session.exchanges, { learner: line, partner: t.replyJa }],
            stepsDone: mergeSteps(session.stepsDone, t.stepsDone),
            finished: t.finished,
            hints: t.suggestions,
          },
        })
      },
    )
    return ok
  }

  const end = (session: Session) => {
    ai.stop()
    setStage(
      session.exchanges.length > 0 ? { kind: 'debrief', session } : { kind: 'card', card: session.card, attempt: session.attempt, retry: session.retry },
    )
  }

  switch (stage.kind) {
    case 'pick':
      return <ScenarioPicker online={online} level={level} onLevel={setLevel} onPick={(card) => setStage({ kind: 'card', card, attempt: 1 })} />
    case 'card':
      return (
        <RoleCardView
          card={stage.card}
          attempt={stage.attempt}
          focus={stage.retry?.focus ?? []}
          level={level}
          words={words}
          useWords={useWords}
          onUseWords={setUseWords}
          online={online}
          busy={ai.busy}
          error={ai.error}
          onStart={() => void start(stage.card, useWords ? (words ?? []) : [], stage.attempt, stage.retry)}
          onStop={ai.stop}
          onBack={() => {
            ai.stop()
            ai.setError(undefined)
            setStage({ kind: 'pick' })
          }}
          say={say}
        />
      )
    case 'talk':
      return (
        <Conversation
          session={stage.session}
          online={online}
          busy={ai.busy}
          error={ai.error}
          onSend={(line) => send(stage.session, line)}
          onStop={ai.stop}
          onEnd={() => end(stage.session)}
          say={say}
        />
      )
    case 'debrief':
      return (
        <DebriefView
          key={`${stage.session.card.id}-${stage.session.attempt}`}
          session={stage.session}
          online={online}
          say={say}
          onAgain={(retry) => {
            ai.setError(undefined)
            setStage({ kind: 'card', card: stage.session.card, attempt: stage.session.attempt + 1, retry })
          }}
          onPickOther={() => setStage({ kind: 'pick' })}
        />
      )
  }
}
