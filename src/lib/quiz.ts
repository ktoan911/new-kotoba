import type { Note, NoteQuiz } from '../db/types'
import { toHiragana } from '../ai/wordUse'
import { foldVi } from './dict/words'
import { soundKey } from './romaji'
import { shuffle } from './shuffle'

/**
 * Quiz (pure). What it is built on:
 * - testing yourself is among the most useful ways to study, more so when the answer is recalled than recognised, and
 *   when it is spaced over days (Dunlosky 2013; successive relearning, Rawson & Dunlosky). So a word climbs three
 *   levels, at most one a day: choose the meaning → choose the word → write it. A miss sends it back to the first.
 * - three options are enough, and wrong options must be plausible (Rodriguez 2005; Little & Bjork 2015): they come
 *   from the learner's own words, alike in kind, kanji and length, never with the same meaning.
 * - the answer is shown at once (feedback undoes what a wrong option might teach), and a missed word comes back
 *   later in the same quiz until it is answered right.
 */

export interface QuizItem {
  note: Note
  /** the Japanese asked about: the first line of the front */
  word: string
  /** kana, when the back starts with it or the word is all kana; may hold several ("なに・なん") */
  reading?: string
  meaning: string
}

export type QuizType = 'meaning' | 'reading' | 'word' | 'listen' | 'type'

export interface QuizOption {
  text: string
  item: QuizItem
}

export interface QuizQuestion {
  /** unique in the quiz (a word asked again is a new question) */
  key: number
  type: QuizType
  item: QuizItem
  /** none for `type` */
  options: QuizOption[]
  /** asked again after a miss: it does not count in the score */
  again: boolean
}

export const OPTIONS = 3
/** A missed word comes back after this many other questions (or at the end). */
export const AGAIN_AFTER = 3
/** …and at most this many times. */
export const AGAIN_MAX = 3
/** With fewer learnt words than this there is nothing to quiz yet. */
export const QUIZ_MIN_WORDS = 4

const JAPANESE = /[぀-ヿㇰ-ㇿ㐀-䶿一-鿿豈-﫿々ｦ-ﾟ]/
const KANJI = /[㐀-䶿一-鿿豈-﫿々]/g
const KANA_ONLY = /^[぀-ヿｦ-ﾟ・、,;\s~〜～/]+$/
/** The kana at the start of a back, up to a separator: "ねこ · con mèo", "ねこ - con mèo", "[ねこ] con mèo". */
const READING = /^[[(（【]?\s*([~〜～]?[぀-ヿｦ-ﾟ][぀-ヿｦ-ﾟ・、,;\s~〜～/]*?)\s*[\])）】]?\s*(?:[·\-–—:：|=]\s*|・\s*(?![\s぀-ヿｦ-ﾟ])|\n|\s(?=[^぀-ヿ])|(?<=[\])）】]))([\s\S]*)$/
const MEANING_MAX = 90

/** The question's view of a note; undefined when it has no Japanese word on the front or no meaning on the back. */
export function quizItem(note: Note): QuizItem | undefined {
  const word = note.front.split('\n')[0].trim()
  if (!JAPANESE.test(word) || [...word].length > 30) return undefined
  const back = note.back.trim()
  const m = READING.exec(back)
  const reading = m?.[1].trim() ?? (KANA_ONLY.test(word) ? word : undefined)
  const meaning = (m ? m[2] : back)
    .split('\n')
    .map((l) => l.trim())
    .find((l) => /\p{L}/u.test(l) && !KANA_ONLY.test(l))
  if (!meaning) return undefined
  const chars = [...meaning]
  return { note, word, reading, meaning: chars.length > MEANING_MAX ? `${chars.slice(0, MEANING_MAX).join('')}…` : meaning }
}

/** The meaning without any Japanese in it, so asking for the word does not give it away. */
export function promptMeaning(item: QuizItem): string {
  const t = item.meaning
    .replace(/\([^()]*[぀-ヿ㐀-䶿一-鿿々][^()]*\)/g, '')
    .replace(/[぀-ヿ㐀-䶿一-鿿々]+/g, '…')
    .trim()
  return /\p{L}/u.test(t) ? t : item.meaning
}

const readings = (item: QuizItem) => (item.reading ?? '').split(/[・、,;/]/).map((r) => r.trim()).filter(Boolean)

/** The separate meanings of a word, for telling synonyms: notes in brackets are left out. */
const senses = (item: QuizItem): string[] =>
  item.meaning
    .replace(/\([^)]*\)/g, ' ')
    .split(/[,;/·]/)
    .map((s) => s.replace(/[~…]/g, '').replace(/\s+/g, ' ').trim().toLowerCase())
    .filter(Boolean)

/** Two words that could both answer the same question. */
export function sameMeaning(a: QuizItem, b: QuizItem): boolean {
  const of = new Set(senses(a))
  return senses(b).some((s) => of.has(s))
}

const sameSound = (a: QuizItem, b: QuizItem) => {
  const of = new Set(readings(a).map(soundKey))
  return readings(b).some((r) => of.has(soundKey(r)))
}

type Kind = 'affix' | 'katakana' | 'verb' | 'adjective' | 'other'
function kindOf(word: string): Kind {
  if (/[~〜～]/.test(word)) return 'affix'
  if (/^[ァ-ヿー\s]+$/.test(word)) return 'katakana'
  if (/[一-鿿々][ぁ-ん]*[うくぐすつぬぶむる]$/.test(word)) return 'verb'
  if (/[一-鿿々][ぁ-ん]*い$/.test(word)) return 'adjective'
  return 'other'
}

/** How easily `b` is taken for `a`: higher is a better wrong option. */
export function likeness(a: QuizItem, b: QuizItem, type: QuizType): number {
  const kanji = new Set(a.word.match(KANJI) ?? [])
  let n = kindOf(a.word) === kindOf(b.word) ? 3 : 0
  if ((b.word.match(KANJI) ?? []).some((c) => kanji.has(c))) n += 2
  if (a.note.deckId === b.note.deckId) n += 1
  const [x, y] = type === 'reading' || type === 'listen' ? [readings(a)[0] ?? '', readings(b)[0] ?? ''] : [a.word, b.word]
  if (Math.abs([...x].length - [...y].length) <= 1) n += 1
  if (type === 'reading' || type === 'listen') {
    if (x[0] === y[0]) n += 2
    if (x.at(-1) === y.at(-1)) n += 2
  }
  return n
}

const optionText = (item: QuizItem, type: QuizType): string | undefined =>
  type === 'word' ? item.word : type === 'reading' ? item.reading : item.meaning

/** The wrong options: two picked at random among the most alike, none of which would also be right. */
function wrongOptions(item: QuizItem, type: QuizType, pool: readonly QuizItem[], rng: () => number): QuizOption[] {
  const ranked = shuffle([...pool], rng)
    .filter((x) => {
      if (x.note.id === item.note.id || x.word === item.word || !optionText(x, type)) return false
      if (type === 'reading') return x.word.match(KANJI) !== null && !sameSound(item, x)
      return !sameMeaning(item, x) && !(type === 'listen' && sameSound(item, x))
    })
    .map((x) => ({ x, n: likeness(item, x, type) }))
    .sort((a, b) => b.n - a.n)
    .slice(0, 5)
  const out: QuizOption[] = []
  const seen = new Set([foldVi(optionText(item, type)!)])
  for (const { x } of shuffle(ranked, rng)) {
    const text = optionText(x, type)!
    if (out.length >= OPTIONS - 1 || seen.has(foldVi(text))) continue
    seen.add(foldVi(text))
    out.push({ text, item: x })
  }
  return out
}

/** 0 choose the meaning, 1 choose the word, 2 write it. A word remembered for 3 weeks or more starts one higher. */
export const quizLevel = (quiz: NoteQuiz | undefined, mature: boolean): number =>
  quiz && quiz.streak === 0 ? 0 : Math.min(2, (quiz?.streak ?? 0) + (mature ? 1 : 0))

export interface QuestionOptions {
  /** a Japanese voice is there: listening questions */
  voice: boolean
  /** the learner accepts questions answered by typing */
  typing: boolean
  rng?: () => number
}

/** A question on `item` at `level`; undefined when no question can be made (too few other words). */
export function makeQuestion(
  item: QuizItem,
  level: number,
  pool: readonly QuizItem[],
  opts: QuestionOptions,
): Pick<QuizQuestion, 'type' | 'item' | 'options'> | undefined {
  const rng = opts.rng ?? Math.random
  const hasKanji = item.word.match(KANJI) !== null
  const canType = opts.typing && readings(item).length > 0
  const byLevel: QuizType[][] = [
    ['meaning', ...(hasKanji && item.reading ? (['reading'] as const) : [])],
    ['word', ...(opts.voice && item.reading ? (['listen'] as const) : [])],
    canType ? ['type'] : ['word'],
  ]
  const order = [...shuffle(byLevel[level], rng), 'word', 'meaning'] as QuizType[]
  for (const type of order) {
    if (type === 'type') return { type, item, options: [] }
    const wrong = wrongOptions(item, type, pool, rng)
    if (wrong.length < OPTIONS - 1) continue
    return { type, item, options: shuffle([{ text: optionText(item, type)!, item }, ...wrong], rng) }
  }
  return canType ? { type: 'type', item, options: [] } : undefined
}

export type TypedResult = 'right' | 'synonym' | 'wrong'

/**
 * Checks a typed answer: the word itself, or its reading in kana or romaji. Another of the learner's words with
 * the same meaning is right too (`synonym`): the question could not tell them apart.
 */
export function checkTyped(answer: string, item: QuizItem, pool: readonly QuizItem[]): TypedResult {
  const plain = answer.normalize('NFKC').replace(/[\s~〜～]/g, '')
  if (!plain) return 'wrong'
  const key = soundKey(answer)
  const fits = (x: QuizItem) => x.word.normalize('NFKC').replace(/[\s~〜～]/g, '') === plain || readings(x).some((r) => soundKey(r) === key)
  if (fits(item)) return 'right'
  return pool.some((x) => x.note.id !== item.note.id && sameMeaning(item, x) && fits(x)) ? 'synonym' : 'wrong'
}

/** "4 chữ kana, bắt đầu bằng が": what the hint button says. */
export function typedHint(item: QuizItem): string {
  const r = [...toHiragana(readings(item)[0] ?? '').replace(/[~〜～\s]/g, '')]
  return `${r.length} chữ kana, bắt đầu bằng ${r[0]}`
}

export interface QuizCandidate {
  item: QuizItem
  /** often answered "Chưa thuộc" lately */
  weak: boolean
  /** remembered for 3 weeks or more */
  mature: boolean
}

/**
 * The words of one quiz: missed last time and hard ones first, but no more than half of it (a quiz answered right
 * some 70–80% of the time teaches best), then words never quizzed, then those quizzed longest ago.
 */
export function pickWords<T extends QuizCandidate>(all: readonly T[], n: number, rng: () => number = Math.random): T[] {
  const mixed = shuffle([...all], rng)
  const hard = mixed.filter((c) => c.weak || c.item.note.quiz?.streak === 0).slice(0, Math.ceil(n / 2))
  const taken = new Set(hard)
  const rest = mixed.filter((c) => !taken.has(c)).sort((a, b) => (a.item.note.quiz?.at ?? 0) - (b.item.note.quiz?.at ?? 0))
  return shuffle([...hard, ...rest.slice(0, n - hard.length)], rng)
}

/** The word's quiz record after a first answer. It climbs only on another study day than its last question. */
export function afterAnswer(before: NoteQuiz | undefined, ok: boolean, now: number, todayStart: number): NoteQuiz {
  const q = before ?? { right: 0, wrong: 0, streak: 0, at: 0 }
  if (!ok) return { ...q, wrong: q.wrong + 1, streak: 0, at: now }
  return { ...q, right: q.right + 1, streak: q.at >= todayStart ? q.streak : q.streak + 1, at: now }
}

/** Puts a missed question back `AGAIN_AFTER` questions later in `rest`, or at the end. */
export function askAgain<T>(rest: readonly T[], q: T): T[] {
  return [...rest.slice(0, AGAIN_AFTER), q, ...rest.slice(AGAIN_AFTER)]
}
