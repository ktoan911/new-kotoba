import { describe, expect, it } from 'vitest'
import type { Note, NoteQuiz } from '../db/types'
import { afterAnswer, askAgain, checkTyped, makeQuestion, pickWords, promptMeaning, quizItem, quizLevel, typedHint, type QuizItem } from './quiz'

const note = (front: string, back: string, quiz?: NoteQuiz): Note => ({
  id: `${front}|${back}`, deckId: 'd', front, back, tags: [], createdAt: 0, updatedAt: 0, ...(quiz && { quiz }),
})
const item = (front: string, back: string, quiz?: NoteQuiz): QuizItem => quizItem(note(front, back, quiz))!

const cat = item('猫', 'ねこ · con mèo')
const POOL = [
  cat, item('犬', 'いぬ · con chó'), item('鳥', 'とり · con chim'), item('魚', 'さかな · con cá'),
  item('食べる', 'たべる · ăn'), item('飲む', 'のむ · uống'), item('見る', 'みる · xem'), item('テレビ', 'ti vi'),
]
const all = { voice: true, typing: true }

describe('quizItem', () => {
  it('tách từ, cách đọc, nghĩa từ nhiều kiểu thẻ', () => {
    expect(cat).toMatchObject({ word: '猫', reading: 'ねこ', meaning: 'con mèo' })
    expect(item('猫', 'ねこ - con mèo')).toMatchObject({ reading: 'ねこ', meaning: 'con mèo' })
    expect(item('猫', '[ねこ] con mèo')).toMatchObject({ reading: 'ねこ', meaning: 'con mèo' })
    expect(item('猫', 'ねこ\ncon mèo\n猫がいる。')).toMatchObject({ reading: 'ねこ', meaning: 'con mèo' })
    expect(item('テレビ', 'ti vi')).toMatchObject({ reading: 'テレビ', meaning: 'ti vi' })
    expect(item('何', 'なに・なん · cái gì')).toMatchObject({ reading: 'なに・なん', meaning: 'cái gì' })
    expect(item('～円', '～えん · ~ yên')).toMatchObject({ reading: '～えん', meaning: '~ yên' })
    expect(item('猫', 'con mèo').reading).toBeUndefined()
  })
  it('bỏ thẻ không có từ tiếng Nhật hoặc không có nghĩa', () => {
    expect(quizItem(note('cat', 'con mèo'))).toBeUndefined()
    expect(quizItem(note('猫', 'ねこ'))).toBeUndefined()
  })
  it('đề hỏi từ không để lộ tiếng Nhật', () => {
    expect(promptMeaning(item('開く', 'あく · mở (窓が開く)'))).toBe('mở')
  })
})

describe('makeQuestion', () => {
  it('ba lựa chọn khác nhau, đúng một đáp án, ở mọi nấc', () => {
    for (let i = 0; i < 60; i++) {
      for (const level of [0, 1]) {
        const q = makeQuestion(cat, level, POOL, all)!
        expect(q.options).toHaveLength(3)
        expect(new Set(q.options.map((o) => o.text)).size).toBe(3)
        expect(q.options.filter((o) => o.item === cat)).toHaveLength(1)
        expect(level === 0 ? ['meaning', 'reading'] : ['word', 'listen']).toContain(q.type)
      }
    }
    expect(makeQuestion(cat, 2, POOL, all)).toMatchObject({ type: 'type', options: [] })
  })
  it('tắt gõ và không có giọng đọc thì không ra hai loại đó', () => {
    for (let i = 0; i < 20; i++) {
      expect(makeQuestion(cat, 2, POOL, { voice: false, typing: false })!.type).toBe('word')
      expect(makeQuestion(cat, 1, POOL, { voice: false, typing: false })!.type).toBe('word')
    }
  })
  it('không lấy từ đồng nghĩa làm đáp án nhiễu', () => {
    const pool = [cat, item('ねこちゃん', 'con mèo, mèo con'), ...POOL.slice(1, 3)]
    for (let i = 0; i < 30; i++) expect(makeQuestion(cat, 1, pool, all)!.options.map((o) => o.item.word)).not.toContain('ねこちゃん')
  })
  it('quá ít từ khác thì chuyển sang gõ, hoặc không ra câu', () => {
    expect(makeQuestion(cat, 0, [cat], all)!.type).toBe('type')
    expect(makeQuestion(cat, 0, [cat], { voice: true, typing: false })).toBeUndefined()
  })
})

describe('checkTyped', () => {
  it('nhận kanji, kana, romaji; báo sai khi khác', () => {
    for (const s of ['猫', 'ねこ', 'ネコ', 'neko', ' Neko ']) expect(checkTyped(s, cat, POOL)).toBe('right')
    expect(checkTyped('いぬ', cat, POOL)).toBe('wrong')
    expect(checkTyped(' ', cat, POOL)).toBe('wrong')
    expect(checkTyped('nan', item('何', 'なに・なん · cái gì'), POOL)).toBe('right')
  })
  it('từ khác cùng nghĩa cũng được tính', () => {
    const father = item('父', 'ちち · bố')
    expect(checkTyped('おとうさん', father, [father, item('お父さん', 'おとうさん · bố')])).toBe('synonym')
  })
  it('gợi ý', () => expect(typedHint(cat)).toBe('2 chữ kana, bắt đầu bằng ね'))
})

describe('tiến độ', () => {
  const DAY = 86_400_000
  it('mỗi ngày lên tối đa một nấc, sai thì về đầu và hôm đó ở lại', () => {
    let q = afterAnswer(undefined, true, 10 * DAY + 5, 10 * DAY)
    expect(q).toEqual({ right: 1, wrong: 0, streak: 1, at: 10 * DAY + 5 })
    q = afterAnswer(q, true, 10 * DAY + 9, 10 * DAY)
    expect(q.streak).toBe(1)
    q = afterAnswer(q, true, 11 * DAY + 1, 11 * DAY)
    expect(quizLevel(q, false)).toBe(2)
    q = afterAnswer(q, false, 11 * DAY + 2, 11 * DAY)
    expect([q.streak, quizLevel(q, true)]).toEqual([0, 0])
    expect(afterAnswer(q, true, 11 * DAY + 3, 11 * DAY).streak).toBe(0)
    expect([quizLevel(undefined, false), quizLevel(undefined, true)]).toEqual([0, 1])
  })
  it('từ sai quay lại sau ba câu, hoặc ở cuối', () => {
    expect(askAgain([1, 2, 3, 4], 9)).toEqual([1, 2, 3, 9, 4])
    expect(askAgain([1], 9)).toEqual([1, 9])
  })
  it('từ khó chiếm tối đa nửa bài, còn lại là từ lâu chưa hỏi', () => {
    const c = (i: number, weak: boolean, at?: number) => ({
      item: item(`字${i}`, `x · nghĩa ${i}`, at === undefined ? undefined : { right: 1, wrong: 0, streak: 1, at }), weak, mature: false,
    })
    const words = [...Array.from({ length: 8 }, (_, i) => c(i, true, 50)), c(10, false), c(11, false, 5), c(12, false, 9)]
    const picked = pickWords(words, 4)
    expect(picked).toHaveLength(4)
    expect(picked.filter((p) => p.weak)).toHaveLength(2)
    expect(picked.filter((p) => !p.weak).map((p) => p.item.word).sort()).toEqual(['字10', '字11'])
    expect(pickWords(words, 20)).toHaveLength(11)
  })
})
