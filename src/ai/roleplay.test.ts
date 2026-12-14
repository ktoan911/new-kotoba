import { describe, expect, it } from 'vitest'
import { customScenario, roleplayTask, SCENARIOS, validateTurn, type Exchange } from './roleplay'
import { AiError } from './types'
import { cardWord, usesWord, wordStem } from './wordUse'

const cafe = SCENARIOS[0]
const words = [
  { front: '温かい', back: 'あたたかい · ấm' },
  { front: '砂糖', back: 'さとう\nđường' },
]
const reply = (over: object = {}) => ({
  checkVi: 'Sai trợ từ.',
  feedbackStatus: 'can_sua',
  feedbackCorrectedJa: 'コーヒーをください。',
  feedbackNoteVi: 'Dùng 「を」.',
  replyJa: '温かいコーヒーですね。',
  meaningVi: 'Cà phê nóng nhé.',
  ...over,
})
const userOf = (t: ReturnType<typeof roleplayTask>) => JSON.parse(t.request.user)

describe('roleplayTask', () => {
  it('the opening sends the situation, level and words, no sentence and no feedback', () => {
    const t = roleplayTask({ scenario: cafe, level: 'co_ban', words, history: [] })
    expect(userOf(t)).toEqual({
      scenario: { title: 'Ở quán cà phê', learnerRole: 'khách', characterRole: 'Nhân viên', goal: 'gọi một đồ uống và trả tiền' },
      level: 'co_ban',
      words: [
        { index: 1, front: '温かい', back: 'あたたかい · ấm' },
        { index: 2, front: '砂糖', back: 'さとう\nđường' },
      ],
      history: [],
    })
    expect(t.request.system).not.toContain('温かい')
    expect(t.validate(reply())).toEqual({ replyJa: '温かいコーヒーですね。', meaningVi: 'Cà phê nóng nhé.', feedback: null, usedWords: [] })
  })

  it('a turn sends the opening until there is an exchange, then the last four exchanges', () => {
    const first = roleplayTask({ scenario: cafe, level: 'co_ban', words: [], opening: 'いらっしゃいませ。', history: [], sentence: 'コーヒーがください。' })
    expect(userOf(first)).toMatchObject({ opening: 'いらっしゃいませ。', history: [], sentence: 'コーヒーがください。' })

    const history: Exchange[] = Array.from({ length: 6 }, (_, i) => ({ learner: `文${i}`, reply: `返${i}` }))
    const later = userOf(roleplayTask({ scenario: cafe, level: 'trung_cap', words: [], opening: 'いらっしゃいませ。', history, sentence: 'はい。' }))
    expect(later.opening).toBeUndefined()
    expect(later.history.map((h: Exchange) => h.learner)).toEqual(['文2', '文3', '文4', '文5'])
  })

  it('drops the oldest exchanges to stay under 8 KiB, never the sentence', () => {
    const long = '長'.repeat(300)
    const history: Exchange[] = Array.from({ length: 4 }, () => ({ learner: long, reply: '返'.repeat(400) }))
    const t = roleplayTask({ scenario: cafe, level: 'co_ban', words, history, sentence: long })
    expect(new TextEncoder().encode(JSON.stringify(t.request)).length).toBeLessThanOrEqual(8 * 1024)
    expect(userOf(t).history.length).toBeLessThan(4)
    expect(userOf(t).sentence).toBe(long)
  })

  it('cuts word faces to 80 characters; a sentence over 300 or more than 5 words is too long', () => {
    const t = roleplayTask({ scenario: cafe, level: 'co_ban', words: [{ front: '語'.repeat(90), back: 'x' }], history: [] })
    expect([...userOf(t).words[0].front]).toHaveLength(80)
    expect(() => roleplayTask({ scenario: cafe, level: 'co_ban', words: [], history: [], sentence: 'あ'.repeat(301) })).toThrow(AiError)
    expect(() => roleplayTask({ scenario: cafe, level: 'co_ban', words: Array(6).fill(words[0]), history: [] })).toThrow(AiError)
  })

  it('a custom situation is one line up to 120 characters', () => {
    expect(customScenario('  phỏng vấn xin việc làm thêm ')).toMatchObject({ id: 'custom', title: 'phỏng vấn xin việc làm thêm', characterRole: 'Người kia' })
    expect(() => customScenario('')).toThrow(AiError)
    expect(() => customScenario('a'.repeat(121))).toThrow(AiError)
  })
})

describe('validateTurn', () => {
  it('keeps one feedback point and finds the words the learner used, not the ones the character said', () => {
    // The reply says 温かい; the learner only said 砂糖.
    expect(validateTurn(reply(), words, '砂糖はいりません。')).toEqual({
      replyJa: '温かいコーヒーですね。',
      meaningVi: 'Cà phê nóng nhé.',
      feedback: { status: 'can_sua', correctedJa: 'コーヒーをください。', noteVi: 'Dùng 「を」.' },
      usedWords: [2],
    })
  })

  it('no feedback when the sentence is fine with nothing to add, or when the model said none', () => {
    expect(validateTurn(reply({ feedbackStatus: 'dung', feedbackCorrectedJa: null, feedbackNoteVi: null }), [], 'はい。').feedback).toBeNull()
    expect(validateTurn(reply({ feedbackStatus: 'none' }), [], 'はい。').feedback).toBeNull()
    expect(validateTurn(reply({ feedbackStatus: 'dung', feedbackNoteVi: 'Rất tự nhiên!' }), [], 'はい。').feedback).toMatchObject({ status: 'dung' })
  })

  it('rejects a reply without Japanese text, an unknown status or wrong types', () => {
    expect(() => validateTurn(reply({ replyJa: ' ' }), [], 'x')).toThrow(AiError)
    expect(() => validateTurn(reply({ feedbackStatus: 'ok' }), [], 'x')).toThrow(AiError)
    expect(() => validateTurn(reply({ meaningVi: 1 }), [], 'x')).toThrow(AiError)
    expect(() => validateTurn(reply({ feedbackNoteVi: 2 }), [], 'x')).toThrow(AiError)
    expect(() => validateTurn('x', [], 'x')).toThrow(AiError)
  })
})

describe('word use on the device', () => {
  it('takes the first Japanese run of the front, or of the back on a reversed card', () => {
    expect(cardWord('温かい (あたたかい)', 'ấm')).toBe('温かい')
    expect(cardWord('ấm áp', 'あたたかい\n温かい')).toBe('あたたかい')
    expect(cardWord('hello', 'world')).toBeNull()
  })

  it('matches conjugated forms by their stem', () => {
    expect(wordStem('温かい')).toBe('温か')
    expect(wordStem('食べる')).toBe('食べ')
    expect(wordStem('準備')).toBe('準備')
    expect(usesWord('温かくて美味しい', '温かい', '')).toBe(true)
    expect(usesWord('昨日パンを食べました', '食べる', '')).toBe(true)
    expect(usesWord('駅へ行きます', '行く', '')).toBe(true)
    expect(usesWord('明日の準備をします', '準備', '')).toBe(true)
    expect(usesWord('近くの駅', '近い', '')).toBe(true)
    expect(usesWord('コーヒーをください', '砂糖', '')).toBe(false)
    expect(usesWord('すしをたべます', 'する', '')).toBe(false) // a one-kana stem never matches
  })
})
