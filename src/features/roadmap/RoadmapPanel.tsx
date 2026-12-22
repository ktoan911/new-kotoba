import { useEffect, useEffectEvent, useState } from 'react'
import { Link } from 'react-router-dom'
import { readAiConfig } from '../../ai/config'
import { getDb } from '../../db/db'
import { ensurePlanned, markTodayDone, readRoadmap, roadmapDeckId, type RoadmapRead } from '../../db/roadmap'
import { saveSettings } from '../../db/settings'
import type { Deck, Settings } from '../../db/types'
import { useLiveQuery, useNow } from '../../hooks/useLiveQuery'
import type { PlanKind, PlanStep } from '../../lib/roadmap'
import Button, { LinkButton } from '../../ui/Button'
import Icon from '../../ui/icons'
import { toast } from '../../ui/toast-store'
import './roadmap.css'

/** For the one-line summary on Học. */
const KIND_SHORT: Record<PlanKind, string> = { hoc: 'học từ mới', luyen: 'luyện dùng từ', on_bu: 'ôn bù' }

export const KIND_TEXT: Record<PlanKind, string> = {
  hoc: 'Ngày học từ mới',
  luyen: 'Ngày luyện dùng từ',
  on_bu: 'Ngày ôn bù',
}

/** The live view of a deck's plan; undefined while loading, null when the deck is gone. */
export function useRoadmap(deckId: string, settings: Settings | undefined): RoadmapRead | null | undefined {
  const now = useNow()
  return useLiveQuery(
    () => (settings ? readRoadmap(getDb(), deckId, now, settings) : undefined),
    [deckId, now, settings],
  )
}

/**
 * The steps that are done as far as the learner can go: reviews and new words count as done once Học has
 * nothing left for the deck today (a review limit, a buried sibling), so a day is never held up by them.
 */
export function effectiveSteps(steps: PlanStep[], cardsLeft: number | undefined): PlanStep[] {
  return steps.map((s) => ((s.key === 'review' || s.key === 'new') && cardsLeft === 0 && !s.finished ? { ...s, finished: true } : s))
}

const practiceHref = (mode: 'sentence' | 'roleplay', ids: string[]) => `/luyen?mode=${mode}&words=${ids.join(',')}`

interface StepsProps {
  data: RoadmapRead
  steps: PlanStep[]
  practice: boolean
}

/** Today's steps, each with where it stands and, for the practice ones, the way there. */
export function RoadmapSteps({ data, steps, practice }: StepsProps) {
  const plan = data.plan!
  const practiceLeft = steps.some((s) => (s.key === 'sentence' || s.key === 'kaiwa') && !s.finished)
  const skip = async () => {
    try {
      await markTodayDone(getDb(), data.deck.id, plan.day)
    } catch {
      toast.show({ message: 'Không lưu được. Hãy thử lại.' })
    }
  }
  return (
    <>
      <ol className="roadmap-steps">
        {steps.map((s) => (
          <li key={s.key} className="roadmap-step" data-finished={s.finished || undefined}>
            <span className="roadmap-step-mark" aria-hidden="true">
              {s.finished ? <Icon name="check" size={16} /> : null}
            </span>
            <span className="roadmap-step-text">
              <StepText step={s} />
              <span className="visually-hidden">{s.finished ? ' (xong)' : ' (chưa xong)'}</span>
            </span>
            {!s.finished && practice && s.key === 'sentence' && (
              <LinkButton className="btn-sm" to={practiceHref('sentence', s.left)}>
                Đặt câu
              </LinkButton>
            )}
            {!s.finished && practice && s.key === 'kaiwa' && (
              <LinkButton className="btn-sm" to={practiceHref('roleplay', s.left)}>
                Nhập vai
              </LinkButton>
            )}
          </li>
        ))}
      </ol>
      {practiceLeft && !practice && (
        <div className="roadmap-note">
          <p>Đặt câu và Nhập vai cần AI: hãy đăng nhập tài khoản trong Cài đặt (và có mạng).</p>
          <Button className="btn-sm" onClick={skip}>
            Bỏ qua phần luyện hôm nay
          </Button>
        </div>
      )}
    </>
  )
}

function StepText({ step: s }: { step: PlanStep }) {
  switch (s.key) {
    case 'review':
      return <>{s.finished ? 'Ôn thẻ đến hạn: xong' : `Ôn thẻ đến hạn: còn ${s.total} thẻ`}</>
    case 'new':
      return (
        <>
          Học {s.total} từ mới <span className="roadmap-count">{Math.min(s.done, s.total)}/{s.total}</span>
        </>
      )
    case 'sentence':
      return (
        <>
          Đặt câu với {s.total} từ đã học <span className="roadmap-count">{s.done}/{s.total}</span>
        </>
      )
    case 'kaiwa':
      return (
        <>
          Nhập vai, tự nhớ ra {s.total} từ khi nói <span className="roadmap-count">{s.done}/{s.total}</span>
        </>
      )
  }
}

/** The deck Học studies on its own, if any, and the top-level decks to offer when it studies several. */
export function useRoadmapScope(settings: Settings | undefined): { deckId?: string; roots: Deck[] } | undefined {
  const decks = useLiveQuery(() => getDb().decks.toArray(), [])
  if (!decks || !settings) return undefined
  const ids = new Set(decks.map((x) => x.id))
  const roots = decks
    .filter((x) => !x.archived && (x.parentId === undefined || !ids.has(x.parentId)))
    .sort((a, b) => a.name.localeCompare(b.name, 'vi', { numeric: true }))
  return { deckId: roadmapDeckId(decks, settings.selectedDeckIds), roots }
}

/** How many decks the "Học theo lộ trình của" row offers before it points to Kho từ. */
const CHOOSER_MAX = 6

interface PanelProps {
  settings: Settings
  /** the AI can be used now (signed in and online) */
  practice: boolean
  /** cards Học still has today for the deck; undefined while it loads */
  cardsLeft: number | undefined
  /** unfold the steps (no card on screen); with a card the panel is one line, so the card still fits */
  expanded: boolean
  /** the plan or the deck changed here: Học reloads so its new cards follow the plan */
  onPlanned?: () => void
}

/**
 * Lộ trình học on the home screen (Học): today's plan of the deck studied, shown by itself, unfolded until
 * the learner folds it. Studying several decks there is no plan: the panel offers to study one of them.
 */
export default function RoadmapPanel({ settings, practice, cardsLeft, expanded, onPlanned }: PanelProps) {
  const scope = useRoadmapScope(settings)
  const deckId = scope?.deckId
  const data = useRoadmap(deckId ?? '', deckId === undefined ? undefined : settings)
  // One line while a card is on screen, unfolded otherwise, unless the learner chose.
  const [userOpen, setUserOpen] = useState<boolean>()
  const open = userOpen ?? expanded

  const planned = useEffectEvent(() => onPlanned?.())
  const needsPlan = deckId !== undefined && !!data?.active && !data.plan
  useEffect(() => {
    if (!needsPlan || deckId === undefined) return
    // The day turned over with Học open (Học plans the day when it loads).
    void ensurePlanned(getDb(), deckId, Date.now(), settings, readAiConfig() !== null).then(() => planned(), () => {})
  }, [needsPlan, deckId, settings])

  const steps = data?.plan ? effectiveSteps(data.steps, cardsLeft) : []
  const allDone = steps.length > 0 && steps.every((s) => s.finished)
  const planDay = data?.plan && !data.plan.done ? data.plan.day : undefined
  useEffect(() => {
    if (allDone && planDay && deckId !== undefined) void markTodayDone(getDb(), deckId, planDay).catch(() => {})
  }, [allDone, planDay, deckId])

  if (!scope) return null
  if (deckId === undefined) {
    if (scope.roots.length < 2) return null
    const choose = async (id: string) => {
      try {
        await saveSettings(getDb(), { selectedDeckIds: [id] })
        onPlanned?.()
      } catch {
        toast.show({ message: 'Không chọn được tập. Hãy thử lại.' })
      }
    }
    return (
      <details
        className="roadmap-panel"
        open={open}
        onToggle={(e) => {
          if (e.currentTarget.open !== open) setUserOpen(e.currentTarget.open)
        }}
      >
        <summary className="roadmap-summary">
          <span className="roadmap-summary-title">Lộ trình: chọn một tập để học</span>
          <Icon name="down" size={16} />
        </summary>
        <div className="roadmap-body">
          <p className="roadmap-reason">
            Đang học nhiều tập nên không có lộ trình. Lộ trình chạy khi học từng tập một:
          </p>
          <div className="roadmap-offer-actions">
            {scope.roots.slice(0, CHOOSER_MAX).map((x) => (
              <Button key={x.id} className="btn-sm" onClick={() => choose(x.id)}>
                {x.name}
              </Button>
            ))}
            {scope.roots.length > CHOOSER_MAX && (
              <LinkButton className="btn-sm" to="/decks">
                Tập khác…
              </LinkButton>
            )}
          </div>
        </div>
      </details>
    )
  }
  // Turned off, or "Chỉ học từ gắn sao" for now: nothing here (Lộ trình in Kho từ turns it back on).
  if (!data || !data.active || !data.plan) return null
  const deck = data.deck
  const finishedCount = steps.filter((s) => s.finished).length
  return (
    <details
      className="roadmap-panel"
      open={open}
      onToggle={(e) => {
        if (e.currentTarget.open !== open) setUserOpen(e.currentTarget.open)
      }}
    >
      <summary className="roadmap-summary">
        <span className="roadmap-summary-title">Lộ trình hôm nay: {KIND_SHORT[data.plan.kind]}</span>
        <span className="roadmap-summary-count">{allDone ? 'Xong hôm nay' : `${finishedCount}/${steps.length} bước`}</span>
        <Icon name="down" size={16} />
      </summary>
      <div className="roadmap-body">
        <p className="roadmap-reason">
          Buổi {data.dayNumber} · {KIND_TEXT[data.plan.kind]} · {deck.name}. {data.plan.reason}
        </p>
        <RoadmapSteps data={data} steps={steps} practice={practice} />
        {allDone && <p className="roadmap-done">Đã xong lộ trình hôm nay. Mai vào học tiếp nhé.</p>}
        <Link className="roadmap-more" to={`/lo-trinh/${deck.id}`}>
          Xem cả lộ trình
        </Link>
      </div>
    </details>
  )
}
