import type { KotobaDB } from '../../db/db'
import { exportBackup, backupFileName, wipeAll } from '../../db/backup'
import { createDeck, deleteDeck, gatherDecks, listDecksWithCounts, mergeDecks, updateDeck } from '../../db/decks'
import { deckNames, loadWordOwners, wordKey } from '../../db/sameWord'
import { applyImport, importSampleN5, loadDeckNotes } from '../../db/importService'
import { addNote, addTags, deleteNotes, moveNotes, removeTags, resetProgress, setSuspended, updateNote } from '../../db/notes'
import { ICS_NAME, reminderIcs } from '../../db/reminder'
import { ensurePlanned, readRoadmap, roadmapActive, roadmapBatch, roadmapDeckId, setRoadmapOptions } from '../../db/roadmap'
import { getSettings, sanitizeSettings, saveSettings } from '../../db/settings'
import { clearStars, setStarred, setStarredOnly } from '../../db/starred'
import { loadStats } from '../../db/statsService'
import { addExtraNew, grade, undo } from '../../db/study'
import type { Deck, Note, Settings } from '../../db/types'
import { loadWeeklyReport } from '../../db/weekly'
import { exportDeck, exportSeenWords } from '../../features/deck/deckActions'
import { deckPath, findDeckByPath, subtreeIds } from '../../lib/decks'
import { buildWordIndex, searchWords, wordBack } from '../../lib/dict/words'
import { downloadText } from '../../lib/download'
import { planImport } from '../../lib/flashImport/plan'
import { detectFaceSep, splitCards, type CardSep, type FaceSep } from '../../lib/flashImport/split'
import { loadKanjiDict, lookupKanji } from '../../lib/kanji/dict'
import { BATCH_MAX, BATCH_MIN, rung, sessionsLeft, type Rung } from '../../lib/roadmap'
import { noteStatus, weakWords } from '../../lib/stats'
import { shiftWeek, weekStart } from '../../lib/weekly'
import { getAccount, signOut } from '../../account/account'
import { getSyncStatus, syncNow } from '../../sync/sync'
import { readAiConfig } from '../config'
import { clip } from '../tasks'
import type { JsonSchema, ToolSpec } from '../types'

/**
 * The Trợ lý's tools (spec 2026-12-14 §5.8): everything the learner can do in the app, through the same
 * functions the screens call. `danger` work (no undo) runs only after the learner presses Xác nhận.
 * Secrets never go through the chat: linking sync, changing the AI key and restoring a file open Cài đặt.
 */

export type ToolKind = 'read' | 'write' | 'danger'
export type Args = Record<string, unknown>

export interface ToolResult {
  /** what the model is told (kept small) */
  data: unknown
  /** a line the chat shows for a change, e.g. "Thêm 2 thẻ vào N5" */
  done?: string
  /** a screen to open once the reply is shown */
  navigate?: string
}

export interface ToolDef {
  spec: ToolSpec
  kind(args: Args): ToolKind
  /** for danger work: what the confirmation card says */
  confirm?(args: Args, d: KotobaDB): Promise<string>
  run(args: Args, d: KotobaDB): Promise<ToolResult>
}

/** A wrong argument: its message goes back to the model as `{error}` so it can fix the call. */
export class ToolInputError extends Error {}

const fail = (message: string): never => {
  throw new ToolInputError(message)
}

// ---- argument helpers ----

const S: JsonSchema = { type: 'string' }
const I: JsonSchema = { type: 'integer' }
const IDS: JsonSchema = { type: 'array', items: { type: 'string' }, description: 'card ids from search_cards' }

function tool(name: string, description: string, properties: Record<string, JsonSchema>, required: string[] = []): ToolSpec {
  return { type: 'function', function: { name, description, parameters: { type: 'object', properties, required } } }
}

function str(args: Args, key: string, opts: { required?: boolean; max?: number } = {}): string | undefined {
  const v = args[key]
  if (v === undefined || v === null || v === '') return opts.required ? fail(`Thiếu ${key}.`) : undefined
  if (typeof v !== 'string') return fail(`${key} phải là chuỗi.`)
  const t = v.trim()
  if (opts.max !== undefined && [...t].length > opts.max) fail(`${key} dài quá ${opts.max} ký tự.`)
  return t
}

function int(args: Args, key: string, min: number, max: number): number | undefined {
  const v = args[key]
  if (v === undefined || v === null) return undefined
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) return fail(`${key} phải là số nguyên từ ${min} đến ${max}.`)
  return v
}

function strings(args: Args, key: string, opts: { required?: boolean; max?: number } = {}): string[] {
  const v = args[key]
  if (v === undefined || v === null) return opts.required ? fail(`Thiếu ${key}.`) : []
  if (!Array.isArray(v) || !v.every((x) => typeof x === 'string')) return fail(`${key} phải là mảng chuỗi.`)
  if (opts.required && v.length === 0) fail(`${key} đang rỗng.`)
  if (opts.max !== undefined && v.length > opts.max) fail(`${key} tối đa ${opts.max} phần tử.`)
  return [...new Set(v.map((x) => x.trim()).filter(Boolean))]
}

function oneOf<T extends string>(args: Args, key: string, values: readonly T[]): T {
  const v = args[key]
  return typeof v === 'string' && (values as readonly string[]).includes(v) ? (v as T) : fail(`${key} phải là một trong: ${values.join(', ')}.`)
}

const face = (s: string) => clip(s, 80).text

/** The notes behind `ids`, all of which must exist. */
async function notesOf(d: KotobaDB, ids: string[]): Promise<Note[]> {
  const found = await d.notes.bulkGet(ids)
  const missing = ids.filter((_, i) => !found[i])
  if (missing.length > 0) fail(`Không có thẻ với id: ${missing.join(', ')}. Hãy dùng search_cards để lấy id.`)
  return found as Note[]
}

async function deckById(d: KotobaDB, id: string): Promise<Deck> {
  return (await d.decks.get(id)) ?? fail(`Không có tập với id ${id}. Hãy dùng get_overview để lấy id.`)
}

/** The deck named by `deckId` or `deckName` (a name or a path "N3 › Bài 5"); `create` makes a missing name. */
async function deckRef(d: KotobaDB, args: Args, create: boolean): Promise<{ deck: Deck; created: boolean }> {
  const id = str(args, 'deckId')
  if (id) return { deck: await deckById(d, id), created: false }
  const name = str(args, 'deckName', { max: 200 }) ?? fail('Cần deckId hoặc deckName.')
  const decks = await d.decks.toArray()
  const found = findDeckByPath(decks, name)
  if (found) return { deck: found, created: false }
  if (!create) return fail(`Không có tập "${name}".`)
  const parts = name.split('›').map((p) => p.trim()).filter(Boolean)
  let parentId: string | undefined
  let deck: Deck | undefined
  for (let i = 0; i < parts.length; i++) {
    const existing = findDeckByPath(await d.decks.toArray(), parts.slice(0, i + 1).join(' › '))
    deck = existing ?? (await createDeck(d, { name: parts[i], parentId }))
    parentId = deck.id
  }
  return { deck: deck!, created: true }
}

const pathOf = async (d: KotobaDB, id: string) => deckPath(await d.decks.toArray(), id)
/** The first fronts of `notes` for a ✓ line or a confirmation card, each cut to 30 characters. */
const words = (notes: Note[], n = 3) =>
  notes
    .slice(0, n)
    .map((x) => clip(x.front.split('\n')[0], 30).text)
    .join(', ') + (notes.length > n ? '…' : '')

/** The deck Học studies on its own when it follows a Lộ trình (its plan decides the day's new words). */
async function plannedDeck(d: KotobaDB, settings: Settings): Promise<Deck | undefined> {
  const decks = await d.decks.toArray()
  const id = roadmapDeckId(decks, settings.selectedDeckIds)
  const deck = decks.find((x) => x.id === id)
  return roadmapActive(deck, Date.now()) ? deck : undefined
}

/** For a change of the new words per day: what it does to the deck that follows a Lộ trình, so the reply is right. */
async function planNote(d: KotobaDB): Promise<{ roadmap?: { deckId: string; newPerSession: number; note: string } }> {
  const settings = await getSettings(d)
  const deck = await plannedDeck(d, settings)
  if (!deck) return {}
  const own = deck.roadmap?.batch !== undefined
  return {
    roadmap: {
      deckId: deck.id,
      newPerSession: roadmapBatch(deck, settings),
      note: own
        ? 'The deck being studied has its own number (newPerSession), which wins; change it with deck_action set_roadmap_batch.'
        : 'The plan already made for today keeps its words; the new number applies from the next study day. For more words today: study_action more_new.',
    },
  }
}

// ---- the tools ----

const getOverview: ToolDef = {
  spec: tool('get_overview', 'Decks (id, path, and with subdecks: cards, learnt, due, starred), today’s reviews/goal/streak, main settings, roadmapDeckId (the deck whose Lộ trình runs, if any).', {}),
  kind: () => 'read',
  async run(_args, d) {
    const [decks, stats, settings] = await Promise.all([listDecksWithCounts(d), loadStats(d), getSettings(d)])
    return {
      data: {
        decks: decks.map((x) => ({
          id: x.id,
          path: x.path,
          cards: x.noteCount,
          learnt: x.learntCount,
          due: x.dueCount,
          starred: x.starredCount,
          ...(x.archived ? { archived: true } : {}),
          ...(x.starredOnlyUntil && x.starredOnlyUntil > Date.now() ? { starredOnly: true } : {}),
        })),
        today: { reviews: stats.reviewsToday, goal: stats.minDailyGoal, streak: stats.streak.current, longestStreak: stats.streak.longest },
        settings: {
          newPerDay: settings.newPerDay,
          maxReviewsPerDay: settings.maxReviewsPerDay,
          dayStartsAt: settings.dayStartsAt,
          theme: settings.theme,
          reminderTime: settings.reminderTime,
          selectedDeckIds: settings.selectedDeckIds,
        },
        roadmapDeckId: (await plannedDeck(d, settings))?.id ?? null,
      },
    }
  },
}

const FILTERS = ['all', 'starred', 'weak', 'suspended', 'new'] as const

const searchCards: ToolDef = {
  spec: tool(
    'search_cards',
    'Find cards by text on either face (query), in a deck and its subdecks (deckId), and/or by filter. Returns ids (max limit, default 20).',
    {
      query: S,
      deckId: S,
      filter: { type: 'string', enum: [...FILTERS], description: 'weak = often answered "not known" lately' },
      limit: I,
    },
  ),
  kind: () => 'read',
  async run(args, d) {
    const query = str(args, 'query')?.normalize('NFC').toLowerCase()
    const deckId = str(args, 'deckId')
    const filter = args.filter === undefined ? 'all' : oneOf(args, 'filter', FILTERS)
    const limit = int(args, 'limit', 1, 50) ?? 20
    const [notes, cards, decks, logs, settings] = await Promise.all([
      d.notes.toArray(),
      d.cards.toArray(),
      d.decks.toArray(),
      filter === 'weak' ? d.reviewLogs.toArray() : Promise.resolve([]),
      getSettings(d),
    ])
    let inDecks: Set<string> | undefined
    if (deckId) {
      await deckById(d, deckId)
      inDecks = subtreeIds(decks, [deckId], { includeArchived: true })
    }
    const byNote = new Map<string, typeof cards>()
    for (const c of cards) byNote.set(c.noteId, [...(byNote.get(c.noteId) ?? []), c])
    const weak = filter === 'weak' ? new Map(weakWords({ logs, cards, notes, decks, now: Date.now(), dayStartsAt: settings.dayStartsAt }, 200).map((w) => [w.note.id, w])) : undefined
    const hits = notes.filter((n) => {
      if (inDecks && !inDecks.has(n.deckId)) return false
      if (query && !`${n.front}\n${n.back}`.normalize('NFC').toLowerCase().includes(query)) return false
      const status = noteStatus(byNote.get(n.id) ?? [])
      if (filter === 'starred') return n.starredAt !== undefined
      if (filter === 'suspended') return status === 'suspended'
      if (filter === 'new') return status === 'new'
      if (filter === 'weak') return weak!.has(n.id)
      return true
    })
    return {
      data: {
        total: hits.length,
        cards: hits.slice(0, limit).map((n) => ({
          id: n.id,
          deck: deckPath(decks, n.deckId),
          front: face(n.front),
          back: face(n.back),
          status: noteStatus(byNote.get(n.id) ?? []),
          ...(n.starredAt !== undefined ? { starred: true } : {}),
          ...(n.tags.length ? { tags: n.tags } : {}),
          ...(weak?.has(n.id) ? { againLast30Days: `${weak.get(n.id)!.again}/${weak.get(n.id)!.total}` } : {}),
        })),
      },
    }
  },
}

const getStats: ToolDef = {
  spec: tool('get_stats', 'Streak, 30-day retention, today, 7-day forecast, status counts, top 10 weak words.', {}),
  kind: () => 'read',
  async run(_args, d) {
    const s = await loadStats(d)
    return {
      data: {
        streak: s.streak,
        reviewsToday: s.reviewsToday,
        dailyGoal: s.minDailyGoal,
        retention30Days: s.retention,
        desiredRetention: s.desiredRetention,
        totalCards: s.totalNotes,
        dueNext7Days: s.forecast30.slice(0, 7),
        statuses: s.distribution,
        weakWords: s.weakWords.slice(0, 10).map((w) => ({ id: w.note.id, front: face(w.note.front), back: face(w.note.back), again: w.again, total: w.total, days: w.againDays })),
      },
    }
  },
}

const lookupKanjiTool: ToolDef = {
  spec: tool('lookup_kanji', 'Look up kanji: Sino-Vietnamese reading, on, kun, Vietnamese or English meanings, strokes, JLPT level and components when available.', { text: S }, ['text']),
  kind: () => 'read',
  async run(args) {
    const text = str(args, 'text', { required: true, max: 200 })!
    const dict = await loadKanjiDict()
    // Keep the full example lists and community comments local to the lookup sheet.
    const data = lookupKanji(text, dict).map(({ char, entry }) => {
      if (!entry) return { char, found: false }
      return {
        char,
        hanViet: entry.han_viet.toLowerCase().split(/,\s*/).filter(Boolean),
        on: entry.onyomi?.split(/\s+/).filter(Boolean) ?? [],
        kun: entry.kunyomi?.split(/\s+/).filter(Boolean) ?? [],
        meanings: entry.meaning.replace(/<\/?i>/g, '').split('\n'),
        meaningLanguage: entry.source === 'kanjidic2' ? 'en' : 'vi',
        strokes: Number(entry.stroke_count),
        jlpt: entry.level ? `N${entry.level}` : null,
        composition: entry.composition,
      }
    })
    return { data }
  },
}

const lookupWord: ToolDef = {
  spec: tool(
    'lookup_word',
    'Offline Japanese-Vietnamese dictionary (Tra từ): search by kanji, kana or Vietnamese meaning. Gives reading, Sino-Vietnamese, meanings, ' +
      'a ready card back, and the deck when a card already has the word. Mostly kanji compounds, so common words can be missing: then answer yourself.',
    { text: S },
    ['text'],
  ),
  kind: () => 'read',
  async run(args, d) {
    const text = str(args, 'text', { required: true, max: 80 })!
    const [dict, notes, decks] = await Promise.all([loadKanjiDict(), d.notes.toArray(), d.decks.toArray()])
    const owned = new Map(notes.map((n) => [n.front.split('\n')[0].trim(), n]))
    return {
      data: {
        words: searchWords(buildWordIndex(dict), text, 8).map((w) => {
          const card = owned.get(w.word)
          return {
            word: w.word,
            reading: w.reading,
            hanViet: w.hanViet,
            back: clip(wordBack(w), 200).text,
            ...(card ? { cardId: card.id, inDeck: deckPath(decks, card.deckId) } : {}),
          }
        }),
      },
    }
  },
}

const getRoadmap: ToolDef = {
  spec: tool(
    'get_roadmap',
    'Lộ trình of a deck (deckId; default the deck being studied): today’s steps, new words per session, learning days left, words per stage. ' +
      'It answers "what do I study today".',
    { deckId: S },
  ),
  kind: () => 'read',
  async run(args, d) {
    const settings = await getSettings(d)
    const decks = await d.decks.toArray()
    const studied = roadmapDeckId(decks, settings.selectedDeckIds)
    const id = str(args, 'deckId') ?? studied
    if (!id) return { data: { running: false, why: 'Several decks (or none) are studied: a Lộ trình runs only when exactly one is. Limits are the usual new words per day.' } }
    const deck = await deckById(d, id)
    const now = Date.now()
    // As the screens do: the day's first look at the studied deck makes its plan.
    if (id === studied) await ensurePlanned(d, id, now, settings, readAiConfig() !== null)
    const r = (await readRoadmap(d, id, now, settings))!
    const stages: Record<Rung, number> = { chua_hoc: 0, da_hoc: 0, da_dat_cau: 0, da_noi: 0, nho_lau: 0 }
    for (const w of r.words) stages[rung(w)]++
    const fronts = new Map((await d.notes.bulkGet(r.steps.flatMap((s) => s.left))).flatMap((n) => (n ? [[n.id, n]] : [])))
    return {
      data: {
        deckId: id,
        deck: deckPath(decks, id),
        running: r.active && id === studied,
        ...(deck.roadmap?.off ? { why: 'Turned off for this deck.' } : !r.active ? { why: 'Paused: the deck is in starred-only mode.' } : id !== studied ? { why: 'Not the only deck studied now.' } : {}),
        newPerSession: r.batch,
        learningDaysLeft: r.batch === 0 ? null : sessionsLeft(stages.chua_hoc, r.batch),
        dueReviews: r.dueReviews,
        stages: { new: stages.chua_hoc, learnt: stages.da_hoc, usedInSentence: stages.da_dat_cau, usedInConversation: stages.da_noi, longTerm: stages.nho_lau },
        ...(r.plan
          ? {
              today: {
                session: r.dayNumber,
                done: r.finished || r.plan.done,
                steps: r.steps.map((s) => ({
                  step: s.key,
                  total: s.total,
                  done: s.done,
                  finished: s.finished,
                  ...(s.optional ? { optional: true } : {}),
                  ...(s.left.length ? { left: s.left.slice(0, 10).flatMap((x) => (fronts.has(x) ? [{ id: x, front: clip(fronts.get(x)!.front.split('\n')[0], 30).text }] : [])) } : {}),
                })),
              },
            }
          : {}),
      },
    }
  },
}

const getWeeklyReport: ToolDef = {
  spec: tool(
    'get_weekly_report',
    'Report of a study week, Monday to Sunday (weeksAgo: 0 = this week so far, 1 = last week…): days, reviews, new words, accuracy, minutes, words used in practice, often forgotten words, and the week before.',
    { weeksAgo: I },
  ),
  kind: () => 'read',
  async run(args, d) {
    const ago = int(args, 'weeksAgo', 0, 52) ?? 0
    const { dayStartsAt } = await getSettings(d)
    const r = await loadWeeklyReport(d, shiftWeek(weekStart(Date.now(), dayStartsAt), -ago, dayStartsAt), dayStartsAt)
    return {
      data: {
        weekFrom: r.week,
        daysStudied: r.daysStudied,
        reviews: r.reviews,
        reviewsPerDayFromMonday: r.perDay,
        newWords: r.newWords,
        accuracy: r.accuracy,
        minutes: r.minutes,
        wordsUsedInSentences: r.sentenceWords,
        wordsUsedInConversation: r.kaiwaWords,
        roadmapDaysDone: r.roadmapDays,
        oftenForgotten: r.hard.map((w) => ({ id: w.noteId, front: face(w.front), back: face(w.back), again: w.again })),
        newWordList: r.newList.slice(0, 30).map((w) => clip(w.front.split('\n')[0], 30).text),
        weekBefore: r.previous,
      },
    }
  },
}

const CARD_SCHEMA: JsonSchema = {
  type: 'array',
  description: 'front = the Japanese word only ("猫"), back = reading · Vietnamese meaning ("ねこ · con mèo").',
  items: {
    type: 'object',
    properties: { front: S, back: S, tags: { type: 'array', items: S } },
    required: ['front', 'back'],
  },
}

/** Which of `fronts` Kho từ already holds and where; read before adding, told to the learner after it. */
async function alreadyIn(d: KotobaDB, fronts: string[]): Promise<{ list: { front: string; decks: string }[]; note: string }> {
  const owners = await loadWordOwners(d)
  const list = [...new Set(fronts)].flatMap((f) => {
    const same = owners.get(wordKey(f))
    return same ? [{ front: face(f), decks: deckNames(same) }] : []
  })
  const shown = list.slice(0, 5).map((x) => `${x.front} ở ${x.decks}`).join('; ')
  return { list: list.slice(0, 20), note: list.length ? ` · Lưu ý, đã có sẵn: ${shown}${list.length > 5 ? ` và ${list.length - 5} từ khác` : ''}` : '' }
}

const addCards: ToolDef = {
  spec: tool(
    'add_cards',
    'Add cards (max 100) to deckId, or to deckName (name or path "N3 › Bài 5"; created if missing). alreadyIn in the result: words some deck already had; tell the user which deck.',
    { deckId: S, deckName: S, cards: CARD_SCHEMA },
    ['cards'],
  ),
  kind: () => 'write',
  async run(args, d) {
    const raw = args.cards
    if (!Array.isArray(raw) || raw.length === 0 || raw.length > 100) fail('cards phải có 1–100 thẻ.')
    const cards = (raw as unknown[]).map((c, i) => {
      const o = (c ?? {}) as Args
      const front = str(o, 'front', { max: 2000 }) ?? fail(`Thẻ ${i + 1} thiếu front.`)
      const back = str(o, 'back', { max: 2000 }) ?? fail(`Thẻ ${i + 1} thiếu back.`)
      return { front, back, tags: strings(o, 'tags', { max: 20 }) }
    })
    return d.transaction('rw', [d.decks, d.notes, d.cards, d.meta], async () => {
      const { deck, created } = await deckRef(d, args, true)
      const dup = await alreadyIn(d, cards.map((c) => c.front))
      const added: Note[] = []
      for (const c of cards) added.push(await addNote(d, deck.id, c))
      const path = await pathOf(d, deck.id)
      return {
        data: { deckId: deck.id, deck: path, createdDeck: created, added: added.map((n) => ({ id: n.id, front: face(n.front) })), ...(dup.list.length ? { alreadyIn: dup.list } : {}) },
        done: `${created ? `Tạo tập ${path} · ` : ''}Thêm ${added.length} thẻ vào ${path}: ${words(added)}${dup.note}`,
      }
    })
  },
}

const editCards: ToolDef = {
  spec: tool(
    'edit_cards',
    'Edit cards: id plus new front and/or back. Progress is kept.',
    { edits: { type: 'array', items: { type: 'object', properties: { id: S, front: S, back: S }, required: ['id'] } } },
    ['edits'],
  ),
  kind: () => 'write',
  async run(args, d) {
    const raw = args.edits
    if (!Array.isArray(raw) || raw.length === 0 || raw.length > 100) fail('edits phải có 1–100 mục.')
    const edits = (raw as unknown[]).map((e) => {
      const o = (e ?? {}) as Args
      const patch: { front?: string; back?: string } = {}
      const front = str(o, 'front', { max: 2000 })
      const back = str(o, 'back', { max: 2000 })
      if (front) patch.front = front
      if (back) patch.back = back
      if (!front && !back) fail('Mỗi mục cần front hoặc back.')
      return { id: str(o, 'id', { required: true })!, patch }
    })
    const notes = await notesOf(d, edits.map((e) => e.id))
    for (const e of edits) await updateNote(d, e.id, e.patch)
    return { data: { edited: edits.length }, done: `Sửa ${edits.length} thẻ: ${words(notes)}` }
  },
}

const CARD_ACTIONS = [
  'star', 'unstar', 'suspend', 'unsuspend', 'move', 'add_tags', 'remove_tags', 'mark_known', 'mark_unknown', 'reset_progress', 'delete',
] as const
type CardAction = (typeof CARD_ACTIONS)[number]
// Grading writes the schedule, a review log, the streak and the undo of Học: the user confirms it like a delete.
const CARD_DANGER: readonly CardAction[] = ['mark_known', 'mark_unknown', 'reset_progress', 'delete']

const cardAction: ToolDef = {
  spec: tool(
    'card_action',
    'Act on cards (ids): star/unstar, suspend/unsuspend, move (to deckId), add_tags/remove_tags (tags), mark_known/mark_unknown ' +
      '(grade as in study), reset_progress, delete. The app asks the user to confirm mark_known, mark_unknown, reset_progress and delete.',
    { action: { type: 'string', enum: [...CARD_ACTIONS] }, ids: IDS, deckId: S, tags: { type: 'array', items: S } },
    ['action', 'ids'],
  ),
  kind: (args) => (CARD_DANGER.includes(args.action as CardAction) ? 'danger' : 'write'),
  async confirm(args, d) {
    const notes = await notesOf(d, strings(args, 'ids', { required: true, max: 500 }))
    if (args.action === 'delete') return `Xóa ${notes.length} thẻ (cả tiến độ học): ${words(notes, 5)}`
    if (args.action === 'mark_known' || args.action === 'mark_unknown') {
      const label = args.action === 'mark_known' ? 'Đã thuộc' : 'Chưa thuộc'
      return `Chấm ${label} ${notes.length} thẻ (ghi vào lịch ôn như khi học): ${words(notes, 5)}`
    }
    return `Học lại từ đầu ${notes.length} thẻ (xóa tiến độ): ${words(notes, 5)}`
  },
  async run(args, d) {
    const action = oneOf(args, 'action', CARD_ACTIONS)
    const ids = strings(args, 'ids', { required: true, max: 500 })
    const notes = await notesOf(d, ids)
    const list = words(notes)
    switch (action) {
      case 'star':
      case 'unstar':
        for (const id of ids) await setStarred(d, id, action === 'star')
        return { data: { ok: true }, done: `${action === 'star' ? 'Gắn sao' : 'Bỏ sao'} ${ids.length} thẻ: ${list}` }
      case 'suspend':
      case 'unsuspend':
        await setSuspended(d, ids, action === 'suspend')
        return { data: { ok: true }, done: `${action === 'suspend' ? 'Tạm ẩn' : 'Bỏ tạm ẩn'} ${ids.length} thẻ: ${list}` }
      case 'move': {
        const deck = await deckById(d, str(args, 'deckId', { required: true })!)
        await moveNotes(d, ids, deck.id)
        return { data: { ok: true }, done: `Chuyển ${ids.length} thẻ sang ${await pathOf(d, deck.id)}: ${list}` }
      }
      case 'add_tags':
      case 'remove_tags': {
        const tags = strings(args, 'tags', { required: true, max: 20 })
        await (action === 'add_tags' ? addTags : removeTags)(d, ids, tags)
        return { data: { ok: true }, done: `${action === 'add_tags' ? 'Gắn nhãn' : 'Bỏ nhãn'} ${tags.join(', ')} cho ${ids.length} thẻ` }
      }
      case 'mark_known':
      case 'mark_unknown': {
        for (const id of ids) {
          const card = await d.cards.where('noteId').equals(id).first()
          if (card) await grade(d, card.id, action === 'mark_known' ? 3 : 1, { durationMs: 0 })
        }
        return { data: { ok: true }, done: `Chấm ${action === 'mark_known' ? 'Đã thuộc' : 'Chưa thuộc'} ${ids.length} thẻ: ${list}` }
      }
      case 'reset_progress':
        await resetProgress(d, ids)
        return { data: { ok: true }, done: `Học lại từ đầu ${ids.length} thẻ: ${list}` }
      case 'delete':
        await deleteNotes(d, ids)
        return { data: { ok: true }, done: `Xóa ${ids.length} thẻ: ${list}` }
    }
  },
}

const DECK_ACTIONS = [
  'create', 'rename', 'describe', 'set_parent', 'set_new_per_day', 'archive', 'unarchive', 'starred_only', 'starred_only_off',
  'clear_stars', 'export_tsv', 'export_seen_txt', 'roadmap_on', 'roadmap_off', 'set_roadmap_batch', 'gather', 'merge', 'delete',
] as const
const GATHER_MODES = ['parent', 'merge'] as const

async function gatherArgs(d: KotobaDB, args: Args) {
  const ids = strings(args, 'deckIds', { required: true, max: 50 })
  if (ids.length < 2) fail('Cần ít nhất hai deckIds.')
  const name = str(args, 'name', { required: true, max: 100 })!
  const mode = args.mode === undefined ? 'parent' : oneOf(args, 'mode', GATHER_MODES)
  return { decks: await Promise.all(ids.map((id) => deckById(d, id))), name, mode }
}

const deckAction: ToolDef = {
  spec: tool(
    'deck_action',
    'Deck (deckId): create (name, optional parentId), rename (name), describe (description), set_parent (parentId; none = root), ' +
      'set_new_per_day (newPerDay; none = global), archive, unarchive, starred_only (study only starred words for days 1-30), starred_only_off, ' +
      'clear_stars, export_tsv (download), export_seen_txt (download a .txt of the words already studied, with meanings), ' +
      'roadmap_on, roadmap_off (the deck’s Lộ trình), set_roadmap_batch (newPerDay 1-50: new words per session of the Lộ trình), ' +
      'gather (deckIds, name: put 2 or more decks into a new deck; mode parent = keep them as subdecks, the default; merge = move all their cards into it), ' +
      'merge (into targetDeckId), delete. The app asks to confirm merge, gather with mode merge, and delete.',
    {
      action: { type: 'string', enum: [...DECK_ACTIONS] },
      deckId: S,
      name: S,
      parentId: S,
      description: S,
      newPerDay: I,
      days: I,
      targetDeckId: S,
      deckIds: { type: 'array', items: S },
      mode: { type: 'string', enum: [...GATHER_MODES] },
    },
    ['action'],
  ),
  kind: (args) =>
    args.action === 'merge' || args.action === 'delete' || (args.action === 'gather' && args.mode === 'merge') ? 'danger' : 'write',
  async confirm(args, d) {
    if (args.action === 'gather') {
      const { decks, name } = await gatherArgs(d, args)
      const all = await d.decks.toArray()
      return `Gộp hẳn ${decks.map((x) => `"${deckPath(all, x.id)}"`).join(', ')} vào tập mới "${name}" (các tập này bị xóa, thẻ và tiến độ giữ nguyên)`
    }
    const deck = await deckById(d, str(args, 'deckId', { required: true })!)
    const all = await listDecksWithCounts(d)
    const counted = all.find((x) => x.id === deck.id)
    if (args.action === 'delete') return `Xóa tập "${counted?.path ?? deck.name}" và ${counted?.noteCount ?? 0} thẻ trong đó (cả tập con và tiến độ học)`
    const target = await deckById(d, str(args, 'targetDeckId', { required: true })!)
    return `Gộp tập "${counted?.path ?? deck.name}" (${counted?.noteCount ?? 0} thẻ) vào "${deckPath(all, target.id)}"`
  },
  async run(args, d) {
    const action = oneOf(args, 'action', DECK_ACTIONS)
    if (action === 'create') {
      const name = str(args, 'name', { required: true, max: 100 })!
      const parentId = str(args, 'parentId')
      if (parentId) await deckById(d, parentId)
      const deck = await createDeck(d, { name, parentId, description: str(args, 'description', { max: 500 }) })
      const path = await pathOf(d, deck.id)
      return { data: { deckId: deck.id, path }, done: `Tạo tập ${path}` }
    }
    if (action === 'gather') {
      const { decks, name, mode } = await gatherArgs(d, args)
      const id = await gatherDecks(d, decks.map((x) => x.id), name, mode)
      return { data: { deckId: id }, done: `Gom ${decks.length} tập vào tập mới ${name}${mode === 'merge' ? ' (gộp hẳn)' : ''}` }
    }
    const deck = await deckById(d, str(args, 'deckId', { required: true })!)
    const path = await pathOf(d, deck.id)
    switch (action) {
      case 'rename': {
        const name = str(args, 'name', { required: true, max: 100 })!
        await updateDeck(d, deck.id, { name })
        return { data: { ok: true }, done: `Đổi tên ${path} thành ${name}` }
      }
      case 'describe':
        await updateDeck(d, deck.id, { description: str(args, 'description', { max: 500 }) })
        return { data: { ok: true }, done: `Sửa mô tả của ${path}` }
      case 'set_parent': {
        const parentId = str(args, 'parentId')
        if (parentId) await deckById(d, parentId)
        await updateDeck(d, deck.id, { parentId })
        return { data: { ok: true }, done: `Chuyển ${path} thành ${await pathOf(d, deck.id)}` }
      }
      case 'set_new_per_day': {
        const n = int(args, 'newPerDay', 0, 200)
        await updateDeck(d, deck.id, { newPerDay: n })
        return { data: { ok: true, ...(await planNote(d)) }, done: n === undefined ? `${path}: từ mới mỗi ngày theo cài đặt chung` : `${path}: ${n} từ mới mỗi ngày` }
      }
      case 'roadmap_on':
      case 'roadmap_off':
        await setRoadmapOptions(d, deck.id, { off: action === 'roadmap_off' })
        return { data: { ok: true }, done: `${action === 'roadmap_off' ? 'Tắt' : 'Bật'} lộ trình của ${path}` }
      case 'set_roadmap_batch': {
        const n = int(args, 'newPerDay', BATCH_MIN, BATCH_MAX) ?? fail(`Cần newPerDay từ ${BATCH_MIN} đến ${BATCH_MAX}.`)
        await setRoadmapOptions(d, deck.id, { batch: n })
        return { data: { ok: true, note: 'Applies from the next study day.' }, done: `Lộ trình của ${path}: ${n} từ mới mỗi buổi, từ buổi sau` }
      }
      case 'archive':
      case 'unarchive':
        await updateDeck(d, deck.id, { archived: action === 'archive' })
        return { data: { ok: true }, done: `${action === 'archive' ? 'Lưu trữ' : 'Bỏ lưu trữ'} ${path}` }
      case 'starred_only': {
        const days = int(args, 'days', 1, 30) ?? fail('Cần days từ 1 đến 30.')
        await setStarredOnly(d, deck.id, days)
        return { data: { ok: true }, done: `${path}: chỉ học từ gắn sao trong ${days} ngày` }
      }
      case 'starred_only_off':
        await setStarredOnly(d, deck.id, null)
        return { data: { ok: true }, done: `${path}: học lại mọi từ` }
      case 'clear_stars':
        await clearStars(d, deck.id)
        return { data: { ok: true }, done: `Bỏ mọi sao trong ${path}` }
      case 'export_tsv':
        await exportDeck(d, deck.id)
        return { data: { ok: true }, done: `Tải ${path}.tsv` }
      case 'export_seen_txt': {
        const n = await exportSeenWords(d, deck.id)
        if (n === 0) fail(`${path} chưa có từ nào đã học.`)
        return { data: { ok: true, words: n }, done: `Tải ${n} từ đã học của ${path} (.txt)` }
      }
      case 'merge': {
        const target = await deckById(d, str(args, 'targetDeckId', { required: true })!)
        if (target.id === deck.id) fail('Không gộp một tập vào chính nó.')
        await mergeDecks(d, deck.id, target.id)
        return { data: { ok: true }, done: `Gộp ${path} vào ${await pathOf(d, target.id)}` }
      }
      case 'delete':
        await deleteDeck(d, deck.id, { mode: 'delete' })
        return { data: { ok: true }, done: `Xóa tập ${path}` }
    }
  },
}

const FACE_SEPS = ['auto', 'tab', 'comma', 'dash'] as const
const CARD_SEPS = ['newline', 'semicolon'] as const

const importText: ToolDef = {
  spec: tool(
    'import_text',
    'Import pasted text like the Import screen: one card per line, faces split by tab, comma or " - " (faceSep, default auto); swap faces. ' +
      'Duplicates skipped, same front updates the back. Into deckId or deckName (created if missing).',
    {
      text: S,
      deckId: S,
      deckName: S,
      faceSep: { type: 'string', enum: [...FACE_SEPS] },
      cardSep: { type: 'string', enum: [...CARD_SEPS] },
      swap: { type: 'boolean' },
    },
    ['text'],
  ),
  kind: () => 'write',
  async run(args, d) {
    const text = str(args, 'text', { required: true, max: 200_000 })!
    const faceArg = args.faceSep === undefined ? 'auto' : oneOf(args, 'faceSep', FACE_SEPS)
    const faceSep: FaceSep = faceArg === 'auto' ? detectFaceSep(text) : faceArg
    const cardSep: CardSep = args.cardSep === undefined ? 'newline' : oneOf(args, 'cardSep', CARD_SEPS)
    const rows = splitCards(text, { face: faceSep, card: cardSep, swap: args.swap === true })
    if (rows.length === 0) fail('Không tách được thẻ nào từ văn bản.')
    return d.transaction('rw', [d.decks, d.notes, d.cards, d.meta], async () => {
      const { deck, created } = await deckRef(d, args, true)
      const plan = planImport(rows, await loadDeckNotes(d, deck.id), deck.id)
      const dup = await alreadyIn(d, plan.filter((r) => r.status === 'new').map((r) => r.front))
      const { added, updated } = await applyImport(d, deck.id, plan)
      const count = (s: string) => plan.filter((r) => r.status === s).length
      const path = await pathOf(d, deck.id)
      return {
        data: { deckId: deck.id, deck: path, added, updated, duplicate: count('duplicate'), missingFace: count('missing'), ...(dup.list.length ? { alreadyIn: dup.list } : {}) },
        done: `${created ? `Tạo tập ${path} · ` : ''}Nhập vào ${path}: ${added} mới, ${updated} cập nhật, ${count('duplicate')} trùng, ${count('missing')} thiếu mặt${dup.note}`,
      }
    })
  },
}

/** Settings the Trợ lý may change; notifications need the learner's own tap (browser permission). */
const SETTING_KEYS: (keyof Settings)[] = [
  'newPerDay', 'maxReviewsPerDay', 'desiredRetention', 'learningSteps', 'relearningSteps', 'dayStartsAt', 'reminderTime',
  'minDailyGoal', 'theme', 'maximumInterval', 'enableFuzz', 'speechRate', 'leechAutoSuspend', 'showBackFirst', 'shuffleReviews',
  'selectedDeckIds',
]

const updateSettings: ToolDef = {
  spec: tool(
    'update_settings',
    'Change settings; changes holds only keys to change: newPerDay, maxReviewsPerDay, desiredRetention (0.8-0.97), learningSteps, relearningSteps ' +
      '(["1m","10m"]), dayStartsAt (hour), reminderTime ("HH:MM"), minDailyGoal, theme (auto|light|dark), maximumInterval, enableFuzz, speechRate (0.5-1.5), ' +
      'leechAutoSuspend, showBackFirst, shuffleReviews (mix the order of the day\'s reviews), selectedDeckIds (decks studied today, [] = all).',
    { changes: { type: 'object' } },
    ['changes'],
  ),
  kind: () => 'write',
  async run(args, d) {
    const changes = args.changes
    if (typeof changes !== 'object' || changes === null || Array.isArray(changes)) return fail('changes phải là object.')
    const keys = Object.keys(changes)
    const unknown = keys.filter((k) => !SETTING_KEYS.includes(k as keyof Settings))
    if (unknown.length) fail(`Không đổi được: ${unknown.join(', ')}.`)
    const ok = sanitizeSettings(changes)
    const bad = keys.filter((k) => !(k in ok))
    if (bad.length) fail(`Giá trị không hợp lệ: ${bad.join(', ')}.`)
    if (ok.selectedDeckIds) for (const id of ok.selectedDeckIds) await deckById(d, id)
    await saveSettings(d, ok)
    return { data: { changed: ok, ...(ok.newPerDay !== undefined ? await planNote(d) : {}) }, done: `Đổi cài đặt: ${keys.join(', ')}` }
  },
}

const STUDY_ACTIONS = ['more_new', 'undo_last_grade', 'add_sample_n5'] as const

const studyAction: ToolDef = {
  spec: tool('study_action', 'more_new: more new words today (count 1-50, default 10); undo_last_grade; add_sample_n5: add the 15-card N5 sample.', {
    action: { type: 'string', enum: [...STUDY_ACTIONS] },
    count: I,
  }, ['action']),
  kind: () => 'write',
  async run(args, d) {
    const action = oneOf(args, 'action', STUDY_ACTIONS)
    if (action === 'more_new') {
      const n = int(args, 'count', 1, 50) ?? 10
      await addExtraNew(d, n)
      return { data: { ok: true }, done: `Thêm ${n} từ mới cho hôm nay` }
    }
    if (action === 'undo_last_grade') {
      const ok = await undo(d)
      return { data: { undone: ok }, done: ok ? 'Hoàn tác lượt chấm vừa rồi' : undefined }
    }
    const deckId = await importSampleN5(d)
    return { data: { deckId }, done: 'Thêm bộ mẫu N5' }
  },
}

const DATA_ACTIONS = ['download_backup', 'download_reminder', 'sync_now', 'sign_out', 'wipe_all'] as const

const dataAction: ToolDef = {
  spec: tool(
    'data_action',
    'download_backup, download_reminder (.ics), sync_now (with the account), sign_out (of the account on this device), wipe_all (erase all data). The app asks to confirm sign_out and wipe_all.',
    { action: { type: 'string', enum: [...DATA_ACTIONS] } },
    ['action'],
  ),
  kind: (args) => (args.action === 'sign_out' || args.action === 'wipe_all' ? 'danger' : 'write'),
  async confirm(args) {
    return args.action === 'wipe_all'
      ? 'Xóa toàn bộ dữ liệu trên máy này: mọi tập, thẻ, tiến độ và cài đặt của tài khoản này (không hoàn tác được; các máy khác của tài khoản cũng bị xóa khi đồng bộ)'
      : 'Đăng xuất khỏi tài khoản trên máy này'
  },
  async run(args, d) {
    const action = oneOf(args, 'action', DATA_ACTIONS)
    switch (action) {
      case 'download_backup': {
        const file = await exportBackup(d)
        downloadText(backupFileName(file.exportedAt), JSON.stringify(file), 'application/json')
        return { data: { ok: true }, done: 'Tải file sao lưu' }
      }
      case 'download_reminder': {
        const { reminderTime } = await getSettings(d)
        downloadText(ICS_NAME, await reminderIcs(d, reminderTime), 'text/calendar;charset=utf-8')
        return { data: { ok: true, time: reminderTime }, done: `Tải file nhắc học lúc ${reminderTime}` }
      }
      case 'sync_now': {
        if (!getAccount()) return { data: { error: 'Máy này chưa đăng nhập.' } }
        await syncNow()
        const { error } = getSyncStatus()
        return error ? { data: { error } } : { data: { ok: true }, done: 'Đồng bộ ngay' }
      }
      case 'sign_out':
        // Starts the app again on the sign-in screen.
        signOut()
        return { data: { ok: true }, done: 'Đăng xuất' }
      case 'wipe_all':
        await wipeAll(d)
        return { data: { ok: true }, done: 'Xóa toàn bộ dữ liệu' }
    }
  },
}

const SCREENS = [
  'study', 'decks', 'deck', 'card', 'flashcards', 'import', 'lookup', 'stats', 'weekly_report', 'roadmap', 'settings', 'practice_roleplay',
  'practice_sentence', 'quiz', 'about',
] as const

const openScreen: ToolDef = {
  spec: tool(
    'open_screen',
    'Open a screen: study, decks, deck (deckId), card (id, edit form), flashcards (free flip, optional deckId), import (optional deckId), lookup (Tra từ, optional text), stats, ' +
      'weekly_report, roadmap (deckId), ' +
      'settings (also: account and sync status, restore a backup file, enable push notifications and reminders, access key for the manager app), ' +
      'practice_roleplay (ids: up to 5 target cards), practice_sentence (ids: up to 3), quiz (Quiz on learnt words), about.',
    { screen: { type: 'string', enum: [...SCREENS] }, deckId: S, id: S, ids: IDS, text: S },
    ['screen'],
  ),
  kind: () => 'read',
  async run(args, d) {
    const screen = oneOf(args, 'screen', SCREENS)
    const deckId = str(args, 'deckId')
    if (deckId) await deckById(d, deckId)
    let path: string
    switch (screen) {
      case 'study': path = '/'; break
      case 'decks': path = '/decks'; break
      case 'deck': path = `/decks/${deckId ?? fail('Cần deckId.')}`; break
      case 'card': {
        const id = str(args, 'id', { required: true })!
        await notesOf(d, [id])
        path = `/notes/${id}`
        break
      }
      case 'flashcards': path = deckId ? `/flashcards/${deckId}` : '/flashcards'; break
      case 'import': path = deckId ? `/import?deck=${deckId}` : '/import'; break
      case 'lookup': {
        const text = str(args, 'text', { max: 80 })
        path = text ? `/tra-tu?q=${encodeURIComponent(text)}` : '/tra-tu'
        break
      }
      case 'stats': path = '/stats'; break
      case 'quiz': path = '/quiz'; break
      case 'weekly_report': path = '/bao-cao-tuan'; break
      case 'roadmap': path = `/lo-trinh/${deckId ?? fail('Cần deckId.')}`; break
      case 'settings': path = '/settings'; break
      case 'practice_roleplay': {
        const ids = strings(args, 'ids', { max: 5 })
        if (ids.length) await notesOf(d, ids)
        path = ids.length ? `/luyen?mode=roleplay&words=${ids.join(',')}` : '/luyen'
        break
      }
      case 'practice_sentence': {
        const ids = strings(args, 'ids', { max: 3 })
        if (ids.length) await notesOf(d, ids)
        path = ids.length ? `/luyen?words=${ids.join(',')}` : '/luyen?words='
        break
      }
      case 'about': path = '/about'; break
    }
    return { data: { opened: screen }, navigate: path }
  },
}

export const TOOLS: readonly ToolDef[] = [
  getOverview, getRoadmap, searchCards, getStats, getWeeklyReport, lookupWord, lookupKanjiTool, addCards, editCards, cardAction, deckAction, importText, updateSettings,
  studyAction, dataAction, openScreen,
]

export const TOOL_BY_NAME = new Map(TOOLS.map((t) => [t.spec.function.name, t]))
