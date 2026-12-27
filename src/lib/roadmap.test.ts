import { describe, expect, it } from 'vitest'
import {
  DAY_MS,
  decidePlanDay,
  planFinished,
  planSteps,
  rung,
  sessionsLeft,
  type PlanDay,
  type PlanInput,
  type WordState,
} from './roadmap'

const T0 = new Date(2026, 11, 22, 4).getTime()
const key = (i: number) => {
  const d = new Date(T0 + i * DAY_MS)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const fresh = (id: string): WordState => ({ id, sentence: 0, kaiwa: 0, mature: false })
const learnt = (id: string, daysAgo: number, extra: Partial<WordState> = {}): WordState => ({
  ...fresh(id),
  learnedAt: T0 - daysAgo * DAY_MS + 1000,
  ...extra,
})
const range = (from: number, to: number, make: (id: string) => WordState) =>
  Array.from({ length: to - from }, (_, i) => make(`w${from + i}`))

const doneDay = (kind: PlanDay['kind'], day = 'x'): PlanDay => ({ day, kind, newIds: [], sentenceIds: [], kaiwaIds: [], done: true, reason: '' })

const input = (over: Partial<PlanInput>): PlanInput => ({
  today: key(0),
  todayStart: T0,
  days: [],
  words: [],
  batch: 5,
  ...over,
})

describe('decidePlanDay', () => {
  it('the first day learns the first batch of new words, oldest first', () => {
    const plan = decidePlanDay(input({ words: range(0, 12, fresh) }))
    expect(plan.kind).toBe('hoc')
    expect(plan.newIds).toEqual(['w0', 'w1', 'w2', 'w3', 'w4'])
    expect(plan.sentenceIds).toEqual([])
    expect(plan.day).toBe(key(0))
  })

  it('the new words a day left unlearnt come first, topped up to a full batch', () => {
    const last: PlanDay = { ...doneDay('hoc', key(-1)), done: false, newIds: ['w0', 'w1', 'w5', 'w6', 'gone'] }
    const words = [learnt('w0', 1), learnt('w1', 1), ...range(2, 12, fresh)]
    const plan = decidePlanDay(input({ days: [last], words }))
    expect(plan.kind).toBe('hoc')
    expect(plan.newIds).toEqual(['w5', 'w6', 'w2', 'w3', 'w4'])
  })

  it('every day brings a full batch of new words, however many learnt words were never used', () => {
    const words = [...range(0, 30, (id) => learnt(id, 5)), ...range(30, 50, fresh)]
    for (const n of [0, 1, 2, 3, 5]) {
      const plan = decidePlanDay(input({ words, days: Array.from({ length: n }, () => doneDay('hoc')) }))
      expect(plan.kind).toBe('hoc')
      expect(plan.newIds).toEqual(['w30', 'w31', 'w32', 'w33', 'w34'])
      expect(plan.sentenceIds).toHaveLength(5)
    }
  })

  it('a limit of 0 plans no new words', () => {
    const plan = decidePlanDay(input({ words: range(0, 5, fresh), batch: 0 }))
    expect(plan.kind).toBe('luyen')
    expect(plan.newIds).toEqual([])
  })

  it('Nhập vai takes words used in a sentence and learnt two days ago or more', () => {
    const words = [
      learnt('old', 4, { sentence: 1 }),
      learnt('recent', 1, { sentence: 1 }),
      learnt('unused', 3),
      ...range(0, 10, fresh),
    ]
    const plan = decidePlanDay(input({ words }))
    expect(plan.kaiwaIds).toEqual(['old'])
    expect(plan.sentenceIds).toEqual(['unused'])
  })

  it('words learnt today are not given to Đặt câu yet', () => {
    const words = [{ ...fresh('today'), learnedAt: T0 + 1000 }, learnt('yday', 1), ...range(0, 10, fresh)]
    const plan = decidePlanDay(input({ words }))
    expect(plan.sentenceIds).toEqual(['yday'])
  })

  it('with every word learnt the days are reviews, with practice offered', () => {
    const words = range(0, 6, (id) => learnt(id, 5, { sentence: 1 }))
    const plan = decidePlanDay(input({ words }))
    expect(plan.kind).toBe('luyen')
    expect(plan.kaiwaIds.length).toBeGreaterThan(0)
  })

  it('without the AI the plan is cards only', () => {
    const words = [...range(0, 10, (id) => learnt(id, 2)), ...range(10, 20, fresh)]
    const plan = decidePlanDay(input({ words, days: [doneDay('hoc'), doneDay('hoc')], practice: false }))
    expect(plan.kind).toBe('hoc')
    expect(plan.sentenceIds).toEqual([])
    expect(plan.kaiwaIds).toEqual([])
  })
})

describe('planSteps', () => {
  const plan: PlanDay = {
    day: key(0),
    kind: 'hoc',
    newIds: ['a', 'b'],
    sentenceIds: ['c', 'gone'],
    kaiwaIds: [],
    done: false,
    reason: '',
  }

  it('counts what is done since the day started; a deleted word counts as done', () => {
    const words = new Map<string, WordState>([
      ['a', learnt('a', 0)],
      ['b', fresh('b')],
      ['c', learnt('c', 1, { sentence: 1, sentenceAt: T0 - 1000 })],
    ])
    const steps = planSteps(plan, { dueReviews: 3, words, since: T0 })
    expect(steps.map((s) => [s.key, s.done, s.total, s.finished])).toEqual([
      ['review', 0, 3, false],
      ['new', 1, 2, false],
      ['sentence', 1, 2, false],
    ])
    expect(steps[2].left).toEqual(['c'])
    expect(steps.map((s) => s.optional)).toEqual([false, false, true])
    expect(planFinished(steps)).toBe(false)
  })

  it('is finished once the cards are, whether or not the words were used', () => {
    const words = new Map<string, WordState>([
      ['a', learnt('a', 0)],
      ['b', learnt('b', 0)],
      ['c', learnt('c', 1)],
    ])
    expect(planFinished(planSteps(plan, { dueReviews: 0, words, since: T0 }))).toBe(true)
  })
})

describe('rung and sessionsLeft', () => {
  it('places a word on the ladder', () => {
    expect(rung(fresh('a'))).toBe('chua_hoc')
    expect(rung(learnt('a', 1))).toBe('da_hoc')
    expect(rung(learnt('a', 1, { sentence: 1 }))).toBe('da_dat_cau')
    expect(rung(learnt('a', 1, { sentence: 1, kaiwa: 1 }))).toBe('da_noi')
    expect(rung(learnt('a', 1, { mature: true }))).toBe('nho_lau')
  })

  it('counts the learning days', () => {
    expect(sessionsLeft(0, 5)).toBe(0)
    expect(sessionsLeft(5, 5)).toBe(1)
    expect(sessionsLeft(10, 5)).toBe(2)
    expect(sessionsLeft(16, 5)).toBe(4)
    expect(sessionsLeft(30, 5)).toBe(6)
  })
})
