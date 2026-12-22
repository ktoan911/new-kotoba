import { useEffect, useState } from 'react'
import { KAIWA_TURNS, turnTask, type KaiwaTurn, type KaiwaWord, type Mission } from '../../ai/kaiwa'
import type { RoleCard } from '../../ai/kaiwaScenarios'
import { getDb } from '../../db/db'
import { loadPracticeWords } from '../../db/recentWords'
import { recordUse } from '../../db/roadmap'
import type { Note } from '../../db/types'
import Conversation, { usedWordSet, wordResults, type Session } from './kaiwa/Conversation'
import DebriefView from './kaiwa/DebriefView'
import RoleCardView from './kaiwa/RoleCardView'
import ScenarioPicker from './kaiwa/ScenarioPicker'
import { useAiRequest, useKaiwaLevel, useSay } from './kaiwa/shared'
import '../../ui/chat.css'

type Stage =
  | { kind: 'pick' }
  | { kind: 'card'; card: RoleCard; attempt: number; retry?: Session['retry']; words?: Note[] }
  | { kind: 'talk'; session: Session }
  | { kind: 'debrief'; session: Session }

/** Steps done so far: what the model says now, never fewer than before (it sees only the recent history). */
const mergeSteps = (before: number[], now: number[]) => [...new Set([...before, ...now])].sort((a, b) => a - b)

/**
 * Nhập vai (Luyện giao tiếp): pick a role card → read it (pre-task) → talk until the task is done or the
 * turns run out → debrief with self-correction, phrases to save as cards, and another round.
 */
/**
 * `initialWords` (from Lộ trình: `?mode=roleplay&words=`) are the words to use; without them, today's new
 * words and the weak ones.
 */
export default function RoleplayPractice({ online, initialWords = [] }: { online: boolean; initialWords?: Note[] }) {
  const say = useSay()
  const [level, setLevel] = useKaiwaLevel()
  const [words, setWords] = useState<Note[]>()
  const [useWords, setUseWords] = useState(true)
  const [stage, setStage] = useState<Stage>({ kind: 'pick' })
  const ai = useAiRequest()

  // Taken once: the page has its words before this mounts, and a word marked as used must not reset them.
  const [planned] = useState(() => (initialWords.length > 0 ? initialWords : undefined))
  useEffect(() => {
    if (planned) {
      setWords(planned)
      return
    }
    let live = true
    loadPracticeWords(getDb())
      .then((ws) => live && setWords(ws))
      .catch(() => live && setWords([]))
    return () => {
      live = false
    }
  }, [planned])

  const wordFaces = (ws: Note[]): KaiwaWord[] => ws.map((n) => ({ front: n.front, back: n.back }))
  /** The session's words with what the turn needs: whether each is used yet, and its mission. */
  const wordsForTurn = (s: Session): KaiwaWord[] => {
    const used = usedWordSet(s)
    return s.words.map((n, i) => ({ front: n.front, back: n.back, used: used.has(i + 1), mission: s.missions[i] as Mission | undefined }))
  }

  /** Opens a session on `card`: the partner's first line. */
  const start = (card: RoleCard, sessionWords: Note[], attempt = 1, retry?: Session['retry']) =>
    ai.run(
      () => turnTask({ card, level, words: wordFaces(sessionWords), history: [], retry, turnsLeft: KAIWA_TURNS }),
      (t: KaiwaTurn) =>
        setStage({
          kind: 'talk',
          session: {
            card,
            level,
            words: sessionWords,
            missions: t.missions,
            wordHints: sessionWords.map(() => 0),
            revealed: [],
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
          words: wordsForTurn(session),
          opening: session.opening,
          history: session.exchanges,
          retry: session.retry,
          turnsLeft: KAIWA_TURNS - session.exchanges.length - 1,
          line,
        }),
      (t: KaiwaTurn) => {
        ok = true
        if (t.replyJa === null) {
          // A help turn: ways to say it; the partner waits.
          setStage({
            kind: 'talk',
            session: {
              ...session,
              items: [...session.items, { kind: 'help', asked: line, suggestions: t.suggestions }],
              revealed: [...new Set([...session.revealed, ...t.revealedWords])],
            },
          })
          return
        }
        // Each word used for the first time in this talk counts once as spoken (Lộ trình, Kho từ).
        const before = usedWordSet(session)
        const fresh = t.usedWords.filter((i) => !before.has(i)).map((i) => session.words[i - 1]?.id).filter((id): id is string => !!id)
        void recordUse(getDb(), fresh, 'kaiwa').catch(() => {})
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
          words={stage.words ?? words}
          useWords={useWords}
          onUseWords={setUseWords}
          online={online}
          busy={ai.busy}
          error={ai.error}
          onStart={() => void start(stage.card, useWords ? (stage.words ?? words ?? []) : [], stage.attempt, stage.retry)}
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
          onHint={(i) => {
            const s = stage.session
            setStage({ kind: 'talk', session: { ...s, wordHints: s.wordHints.map((h, j) => (j === i ? Math.min(h + 1, 3) : h)) } })
          }}
          onContinue={() => setStage({ kind: 'talk', session: { ...stage.session, finished: false } })}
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
            // Round 2 asks again for the words not recalled unaided (all of them if every one was).
            const s = stage.session
            const results = wordResults(s)
            const again = s.words.filter((_, i) => results[i] !== 'nho')
            setStage({ kind: 'card', card: s.card, attempt: s.attempt + 1, retry, words: s.words.length === 0 ? undefined : again.length > 0 ? again : s.words })
          }}
          onPickOther={() => setStage({ kind: 'pick' })}
        />
      )
  }
}
