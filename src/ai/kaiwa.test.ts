import { describe, expect, it } from 'vitest'
import {
  customCardTask,
  debriefTask,
  isVietnamese,
  situationsTask,
  turnTask,
  validateCard,
  validateDebrief,
  validateSituations,
  validateTurn,
} from './kaiwa'
import { findScenario, SCENARIOS } from './kaiwaScenarios'
import { AiError } from './types'

const card = findScenario('aircon')!

const TURN = {
  checkVi: '',
  replyJa: '修理のご依頼ですね。お部屋番号をお願いします。',
  replyVi: 'Anh muốn nhờ sửa nhỉ. Cho tôi xin số phòng.',
  replyKana: 'しゅうりのごいらいですね。おへやばんごうをおねがいします。',
  coachStatus: 'nen_sua',
  coachBetterJa: '修理をお願いしたいんですが。',
  coachNoteVi: 'Dùng 「を」 trước 「お願いします」.',
  stepsDone: [2, 1, 1, 9],
  finished: false,
  suggestions: [{ ja: '203号室です。', vi: 'Phòng 203.' }, { ja: ' ', vi: 'rỗng' }],
}

describe('role cards', () => {
  it('every card has an id, 2–4 steps, a partner, a hidden side and phrases; ids are unique', () => {
    expect(new Set(SCENARIOS.map((s) => s.id)).size).toBe(SCENARIOS.length)
    for (const s of SCENARIOS) {
      expect(s.stepsVi.length).toBeGreaterThanOrEqual(2)
      expect(s.stepsVi.length).toBeLessThanOrEqual(4)
      expect(s.partner.name).not.toBe('')
      expect(s.partnerBriefVi.length).toBeGreaterThan(40)
      expect(s.phrases.length).toBeGreaterThan(0)
    }
    expect(new Set(SCENARIOS.map((s) => s.area))).toEqual(new Set(['doi_song', 'cong_viec', 'giao_luu']))
  })
})

describe('isVietnamese', () => {
  it('tells a help line (Vietnamese, or Latin letters with no Japanese) from a Japanese one', () => {
    expect(isVietnamese('tôi muốn hẹn thứ Bảy')).toBe(true)
    expect(isVietnamese('toi muon hen thu bay')).toBe(true)
    expect(isVietnamese('修理 vào thứ Sáu được không')).toBe(true)
    expect(isVietnamese('203号室です。')).toBe(false)
    expect(isVietnamese('LINE交換しませんか')).toBe(false)
    expect(isVietnamese('OK です')).toBe(false)
  })
})

describe('turnTask', () => {
  it('opening: card with the hidden side, level and words, no line; a line goes as `line`, Vietnamese as `help`', () => {
    const open = turnTask({ card, level: 'N3', words: [{ front: '修理', back: 'しゅうり' }], history: [] })
    const user = JSON.parse(open.request.user)
    expect(user).toMatchObject({ card: { title: card.title, partnerBriefVi: card.partnerBriefVi, register: 'lich_su' }, level: 'N3', history: [] })
    expect(user).not.toHaveProperty('line')
    expect(user).not.toHaveProperty('help')
    expect(open.request.schemaName).toBe('kaiwa_turn')

    const line = JSON.parse(turnTask({ card, level: 'N3', words: [], history: [], opening: 'はい', line: ' 修理がお願いします ' }).request.user)
    expect(line).toMatchObject({ line: '修理がお願いします', opening: 'はい' })
    const help = JSON.parse(turnTask({ card, level: 'N3', words: [], history: [], line: 'tôi muốn nhờ sửa' }).request.user)
    expect(help).toMatchObject({ help: 'tôi muốn nhờ sửa' })
    expect(help).not.toHaveProperty('line')
  })

  it('drops the oldest exchanges to fit, never the line; refuses a line over 300 characters or too many words', () => {
    const history = Array.from({ length: 12 }, (_, i) => ({ learner: '語'.repeat(290) + i, partner: '話'.repeat(390) }))
    const t = turnTask({ card, level: 'N2', words: [], history, line: 'はい' })
    const sentHistory = JSON.parse(t.request.user).history as { learner: string }[]
    expect(sentHistory.length).toBeLessThan(12)
    expect(sentHistory.at(-1)!.learner).toBe(history.at(-1)!.learner)
    expect(new TextEncoder().encode(JSON.stringify(t.request)).length).toBeLessThanOrEqual(t.maxBodyBytes)
    expect(() => turnTask({ card, level: 'N2', words: [], history: [], line: 'あ'.repeat(301) })).toThrow(AiError)
    expect(() => turnTask({ card, level: 'N2', words: Array(6).fill({ front: 'a', back: 'b' }), history: [] })).toThrow(AiError)
  })

  it('validation: steps cleaned and sorted, empty hints dropped, words used found in the learner’s own line', () => {
    const t = validateTurn(TURN, { steps: 3, words: [{ front: '修理', back: 'しゅうり' }, { front: '部屋', back: 'へや' }], line: '修理がお願いします', help: false })
    expect(t).toMatchObject({
      replyJa: '修理のご依頼ですね。お部屋番号をお願いします。',
      coach: { status: 'nen_sua', betterJa: '修理をお願いしたいんですが。' },
      stepsDone: [1, 2],
      suggestions: [{ ja: '203号室です。', vi: 'Phòng 203.' }],
      usedWords: [1],
    })
    // The opening has no coach, never finishes, and counts no words.
    expect(validateTurn({ ...TURN, finished: true }, { steps: 3, words: [{ front: '修理', back: '' }], help: false })).toMatchObject({ coach: null, finished: false, usedWords: [] })
    expect(validateTurn({ ...TURN, coachStatus: 'tot', coachNoteVi: null }, { steps: 3, words: [], line: 'x', help: false }).coach).toBeNull()
    expect(() => validateTurn({ ...TURN, replyJa: '' }, { steps: 3, words: [], line: 'x', help: false })).toThrow(AiError)
    expect(() => validateTurn({ ...TURN, coachStatus: 'great' }, { steps: 3, words: [], line: 'x', help: false })).toThrow(AiError)
  })

  it('sends each word with whether it is used and its idea, and the lines left', () => {
    const mission = { ideaVi: 'Nhờ sửa máy', kana: 'しゅうり' }
    const user = JSON.parse(
      turnTask({ card, level: 'N3', words: [{ front: '修理', back: 'sửa chữa', used: true, mission }, { front: '部屋', back: 'phòng' }], history: [], line: 'はい', turnsLeft: 7 }).request.user,
    )
    expect(user.words).toEqual([
      { index: 1, front: '修理', back: 'sửa chữa', used: true, ideaVi: 'Nhờ sửa máy' },
      { index: 2, front: '部屋', back: 'phòng', used: false },
    ])
    expect(user.turnsLeft).toBe(7)
  })

  it('the opening gives one mission per word: the model’s when it hides the word, else one from the card’s meaning', () => {
    const words = [{ front: '修理', back: 'しゅうり · sửa chữa' }, { front: '部屋', back: 'へや\ncăn phòng' }, { front: '予約', back: 'đặt trước' }]
    const t = validateTurn(
      {
        ...TURN,
        missions: [
          { index: 1, ideaVi: 'Nhờ người ta đến sửa điều hoà', kana: 'しゅうり' },
          { index: 2, ideaVi: 'Nói số 部屋 của bạn', kana: 'heya' },
        ],
      },
      { steps: 3, words, help: false },
    )
    expect(t.missions).toEqual([
      { ideaVi: 'Nhờ người ta đến sửa điều hoà', kana: 'しゅうり' },
      // Japanese in the idea would give the word away; a reading must be kana.
      { ideaVi: 'Dùng từ có nghĩa “căn phòng” vào câu của bạn.', kana: null },
      { ideaVi: 'Dùng từ có nghĩa “đặt trước” vào câu của bạn.', kana: null },
    ])
    // A hint that says a word still to recall is dropped.
    expect(validateTurn({ ...TURN, suggestions: [{ ja: '修理をお願いします', vi: '' }, { ja: 'はい', vi: '' }] }, { steps: 3, words, help: false }).suggestions).toEqual([{ ja: 'はい', vi: '' }])
  })

  it('a word written in kana counts; a used word may appear in hints; a help turn reports the words it gave away', () => {
    const words = [
      { front: '修理', back: 'sửa chữa', mission: { ideaVi: 'x', kana: 'しゅうり' } },
      { front: '部屋', back: 'phòng', used: true, mission: { ideaVi: 'y', kana: 'へや' } },
    ]
    const t = validateTurn({ ...TURN, suggestions: [{ ja: '部屋は203です', vi: '' }] }, { steps: 3, words, line: 'シュウリをおねがいします', help: false })
    expect(t.usedWords).toEqual([1])
    expect(t.suggestions).toEqual([{ ja: '部屋は203です', vi: '' }])
    const help = validateTurn({ ...TURN, replyJa: null, suggestions: [{ ja: '修理をお願いしたいです', vi: '' }] }, { steps: 3, words, help: true })
    expect(help.revealedWords).toEqual([1])
  })

  it('a help turn needs ways to say it and has no reply', () => {
    const help = validateTurn({ ...TURN, replyJa: null, replyVi: null, replyKana: null, coachStatus: 'none' }, { steps: 3, words: [], help: true })
    expect(help).toMatchObject({ replyJa: null, coach: null, finished: false, suggestions: [{ ja: '203号室です。' }] })
    expect(() => validateTurn({ ...TURN, suggestions: [] }, { steps: 3, words: [], help: true })).toThrow(AiError)
  })
})

describe('debriefTask', () => {
  const exchanges = [
    { learner: '修理がお願いします', partner: 'お部屋番号は？' },
    { learner: '203です', partner: '承知しました。' },
  ]

  it('sends the card, steps done and the numbered transcript; needs at least one exchange', () => {
    const t = debriefTask({ card, level: 'N3', stepsDone: [1], exchanges, opening: 'はい' })
    expect(JSON.parse(t.request.user)).toMatchObject({
      card: { title: card.title, register: 'lich_su' },
      stepsDone: [1],
      transcript: [{ turn: 1, learner: '修理がお願いします' }, { turn: 2, learner: '203です' }],
    })
    expect(() => debriefTask({ card, level: 'N3', stepsDone: [], exchanges: [], opening: '' })).toThrow(AiError)
  })

  it('validation fills what the learner said, drops fixes for lines that do not exist or repeat, keeps at most 3', () => {
    const out = validateDebrief(
      {
        outcome: 'dat',
        outcomeVi: 'Xong việc.',
        strengthsVi: ['a', ' ', 'b'],
        fixes: [
          { turn: 1, hintVi: 'Xem lại trợ từ.', betterJa: '修理をお願いします。', whyVi: '' },
          { turn: 1, hintVi: 'lặp', betterJa: 'x', whyVi: '' },
          { turn: 5, hintVi: 'không có', betterJa: 'x', whyVi: '' },
        ],
        phrases: [{ ja: '修理をお願いしたいんですが', kana: 'しゅうりをおねがいしたいんですが', vi: 'nhờ sửa' }],
        nextVi: 'Thử hỏi giờ thợ đến.',
      },
      exchanges,
    )
    expect(out.fixes).toEqual([{ turn: 1, said: '修理がお願いします', hintVi: 'Xem lại trợ từ.', betterJa: '修理をお願いします。', whyVi: '' }])
    expect(out.strengthsVi).toEqual(['a', 'b'])
    expect(out.phrases).toHaveLength(1)
    expect(() => validateDebrief({ outcome: 'ok' }, exchanges)).toThrow(AiError)
  })
})

describe('custom card and word situations', () => {
  it('customCardTask sends the idea and level; validation needs a title, a task, 2+ steps and a hidden side', () => {
    const t = customCardTask(' đi cắt tóc ', 'N4')
    expect(JSON.parse(t.request.user)).toEqual({ idea: 'đi cắt tóc', level: 'N4' })
    expect(() => customCardTask('', 'N4')).toThrow(AiError)
    expect(() => customCardTask('a'.repeat(161), 'N4')).toThrow(AiError)
    const good = {
      title: 'Cắt tóc', area: 'doi_song', situationVi: 'Ở tiệm.', goalVi: 'Cắt ngắn.', stepsVi: ['a', 'b', 'c', 'd', 'e'],
      partnerName: '美容師', partnerRoleVi: 'Thợ', register: 'lich_su', partnerBriefVi: 'Bí mật.', phrases: [{ ja: '短くしてください', vi: 'cắt ngắn giúp' }],
    }
    expect(validateCard(good)).toMatchObject({ id: 'custom', title: 'Cắt tóc', stepsVi: ['a', 'b', 'c', 'd'], partner: { name: '美容師' } })
    expect(() => validateCard({ ...good, stepsVi: ['a'] })).toThrow(AiError)
    expect(() => validateCard({ ...good, register: 'boss' })).toThrow(AiError)
  })

  it('situationsTask takes 1–3 words; validation keeps one situation per known word, in order', () => {
    expect(() => situationsTask([], 'N3')).toThrow(AiError)
    expect(() => situationsTask(Array(4).fill({ front: 'a', back: 'b' }), 'N3')).toThrow(AiError)
    expect(JSON.parse(situationsTask([{ front: '準備', back: 'chuẩn bị' }], 'N2').request.user)).toEqual({ words: [{ index: 1, front: '準備', back: 'chuẩn bị' }], level: 'N2' })
    const out = validateSituations(
      {
        items: [
          { index: 2, situationVi: 'B', partnerJa: null, partnerVi: 'bỏ', tipVi: '' },
          { index: 1, situationVi: 'A', partnerJa: 'もう準備できた？', partnerVi: 'Chuẩn bị xong chưa?', tipVi: 'mẹo' },
          { index: 1, situationVi: 'lặp', partnerJa: null, partnerVi: null, tipVi: '' },
          { index: 3, situationVi: 'ngoài', partnerJa: null, partnerVi: null, tipVi: '' },
        ],
      },
      2,
    )
    expect(out.map((s) => [s.index, s.situationVi, s.partnerVi])).toEqual([
      [1, 'A', 'Chuẩn bị xong chưa?'],
      [2, 'B', null],
    ])
    expect(() => validateSituations({ items: [] }, 1)).toThrow(AiError)
  })
})
