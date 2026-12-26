import type { Card, Deck, FsrsState, Note, Settings } from '../../src/db/types.js'
import { DEFAULT_SETTINGS, withDefaults } from '../../src/db/settings.js'
import { ancestorIds, deckPath, splitPath, subtreeIds } from '../../src/lib/decks.js'
import { createScheduler } from '../../src/lib/srs/fsrs.js'
import type { PushRow } from '../../src/sync/engine.js'
import { agentAccount } from './agentKey.js'
import { query, type Cell, type Turso } from './db.js'
import { badRequest, endpoint, HttpError, isObject, json, type Deps } from './http.js'
import { accountMaxRows, saveRows } from './sync.js'

/**
 * POST /api/agent: what the owner's app hub may do with an account (docs/agent-api.md, protocol `agent/v1`,
 * the same one every app of the hub speaks). It works on the synced records, so what a device has not sent
 * yet is not here, and what is written here reaches every device on its next sync. A write is proposed
 * first (`call`) and saved only by `execute`, after the owner confirmed it in the hub. It never deletes the
 * learner's words: a synced delete drops the content for good.
 */
const PROTOCOL = 'agent/v1'
const BODY_MAX = 256 * 1024
const DEFAULT_TZ = 'Asia/Tokyo'
const DAY_MS = 86_400_000
const HOUR_MS = 3_600_000
const WORDS_MAX = 100
const FACE_MAX = 2000
const RANGE_MAX_DAYS = 366

type Args = Record<string, unknown>
type NoteRow = Pick<Note, 'id' | 'deckId' | 'front' | 'back' | 'tags' | 'updatedAt'> & { starred: boolean }
interface CardRow {
  id: string
  noteId: string
  suspended: boolean
  buriedUntil: number | null
  due: number
  state: FsrsState
}
interface Ctx {
  db: Turso
  account: string
  now: number
  tz: string
  env: Deps['env']
}

// ---- reading the account's records ----

const LIVE = 'FROM kotoba_account_records WHERE account = ? AND deleted = 0 AND data IS NOT NULL AND tbl = '

async function readDecks(c: Ctx): Promise<{ decks: Deck[]; settings: Settings }> {
  const [decks, prefs] = await query(c.db, [
    { sql: `SELECT data ${LIVE}'decks'`, args: [c.account] },
    { sql: `SELECT data ${LIVE}'prefs' AND id = 'settings'`, args: [c.account] },
  ])
  const parse = (v: Cell): unknown => {
    try {
      return JSON.parse(String(v))
    } catch {
      return null // as the sync: a record that does not parse is not there
    }
  }
  return {
    decks: decks.map(([d]) => parse(d) as Deck | null).filter((d): d is Deck => typeof d?.id === 'string' && typeof d.name === 'string'),
    settings: prefs.length ? withDefaults((parse(prefs[0][0]) as { value?: unknown } | null)?.value) : structuredClone(DEFAULT_SETTINGS),
  }
}

/** The notes without their pictures (an old note may carry 500 KB of one). */
async function readNotes(c: Ctx): Promise<NoteRow[]> {
  const [rows] = await query(c.db, [
    {
      sql:
        "SELECT id, json_extract(data, '$.deckId'), json_extract(data, '$.front'), json_extract(data, '$.back'), " +
        `json_extract(data, '$.tags'), json_extract(data, '$.updatedAt'), json_extract(data, '$.starredAt') ${LIVE}'notes' AND json_valid(data)`,
      args: [c.account],
    },
  ])
  return rows.map(([id, deckId, front, back, tags, updatedAt, starredAt]) => ({
    id: String(id),
    deckId: String(deckId),
    front: String(front ?? ''),
    back: String(back ?? ''),
    tags: typeof tags === 'string' ? (JSON.parse(tags) as string[]) : [],
    updatedAt: Number(updatedAt),
    starred: starredAt !== null,
  }))
}

async function readCards(c: Ctx): Promise<CardRow[]> {
  const [rows] = await query(c.db, [
    {
      sql:
        "SELECT id, json_extract(data, '$.noteId'), json_extract(data, '$.suspended'), json_extract(data, '$.buriedUntil'), " +
        `json_extract(data, '$.fsrs.due'), json_extract(data, '$.fsrs.state') ${LIVE}'cards' AND json_valid(data)`,
      args: [c.account],
    },
  ])
  return rows.map(([id, noteId, suspended, buried, due, state]) => ({
    id: String(id),
    noteId: String(noteId),
    suspended: suspended === 1,
    buriedUntil: buried === null ? null : Number(buried),
    due: Number(due),
    state: Number(state) as FsrsState,
  }))
}

interface LogRow {
  at: number
  rating: number
  ms: number
  newNote: boolean
  srs: boolean
}

async function readLogs(c: Ctx, from: number, to: number): Promise<LogRow[]> {
  const at = "json_extract(data, '$.reviewedAt')"
  const [rows] = await query(c.db, [
    {
      sql:
        `SELECT ${at}, json_extract(data, '$.rating'), json_extract(data, '$.durationMs'), json_extract(data, '$.newNote'), ` +
        `json_extract(data, '$.mode') ${LIVE}'reviewLogs' AND json_valid(data) AND ${at} >= ? AND ${at} < ?`,
      args: [c.account, from, to],
    },
  ])
  return rows.map(([t, rating, ms, isNew, mode]) => ({
    at: Number(t),
    rating: Number(rating),
    ms: Number(ms),
    newNote: isNew === 1,
    srs: mode === 'srs',
  }))
}

// ---- study days in the owner's time zone (the server's own clock is UTC) ----

const formats = new Map<string, Intl.DateTimeFormat>()
/** The local wall clock of `tz` at `ms`, read as if it were UTC. */
function wallClock(ms: number, tz: string): number {
  let f = formats.get(tz)
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
    })
    formats.set(tz, f)
  }
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).map((x) => [x.type, Number(x.value)]))
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second)
}
/** YYYY-MM-DD of the study day containing `ms` (it starts at `dayStartsAt`:00 local). */
const studyDay = (ms: number, tz: string, dayStartsAt: number) =>
  new Date(wallClock(ms, tz) - dayStartsAt * HOUR_MS).toISOString().slice(0, 10)
const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10)
/** When the study day `day` starts. */
function dayStart(day: string, tz: string, dayStartsAt: number): number {
  const wall = Date.parse(`${day}T00:00:00Z`) + dayStartsAt * HOUR_MS
  let t = wall
  for (let i = 0; i < 2; i++) t = wall - (wallClock(t, tz) - t) // twice: the offset may change on that very day
  return t
}

// ---- arguments ----

function text(args: Args, key: string, max: number, required = false): string | undefined {
  const v = args[key]
  if (v === undefined || v === null || v === '') {
    if (required) throw badRequest(`Thiếu ${key}.`)
    return undefined
  }
  if (typeof v !== 'string') throw badRequest(`${key} phải là chuỗi.`)
  const t = v.trim()
  if (t === '' && required) throw badRequest(`Thiếu ${key}.`)
  if ([...t].length > max) throw badRequest(`${key} dài quá ${max} ký tự.`)
  return t || undefined
}

interface Word {
  front: string
  back: string
  tags: string[]
}

function wordsArg(args: Args): Word[] {
  const raw = args.words
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > WORDS_MAX) throw badRequest(`words phải có 1–${WORDS_MAX} từ.`)
  return raw.map((v: unknown) => {
    if (!isObject(v)) throw badRequest('Mỗi từ cần front và back.')
    const tags = v.tags ?? []
    if (!Array.isArray(tags) || tags.length > 20 || !tags.every((t) => typeof t === 'string' && t.length <= 100)) {
      throw badRequest('tags phải là mảng chuỗi.')
    }
    return { front: text(v, 'front', FACE_MAX, true)!, back: text(v, 'back', FACE_MAX, true)!, tags: tags as string[] }
  })
}

const fold = (s: string) => s.normalize('NFC').trim().toLowerCase()

/** The deck named by an id, a name or a path ("N3 › Bài 5"); archived decks count only by id. */
function findDeck(decks: Deck[], ref: string): Deck | undefined {
  const active = subtreeIds(decks, decks.map((d) => d.id))
  const path = splitPath(ref).map(fold).join(' › ')
  return (
    decks.find((d) => d.id === ref) ??
    decks.find((d) => active.has(d.id) && fold(deckPath(decks, d.id)) === path) ??
    decks.find((d) => active.has(d.id) && fold(d.name) === path)
  )
}

const isActive = (decks: Deck[], id: string) => {
  const d = decks.find((x) => x.id === id)
  return d !== undefined && !d.archived && !ancestorIds(decks, id).some((a) => decks.find((x) => x.id === a)?.archived)
}

// ---- tools ----

const S = { type: 'string' }
const TOOLS = [
  {
    name: 'get_overview',
    description: 'Các tập từ (id, đường dẫn, số từ, số thẻ đến hạn), số thẻ đến hạn và lượt ôn hôm nay.',
    parameters: { type: 'object', properties: {} },
    write: false,
  },
  {
    name: 'search_words',
    description: 'Tìm từ theo chữ ở mặt trước hoặc mặt sau, có thể trong một tập. Trả id để sửa.',
    parameters: { type: 'object', properties: { query: S, deck: { ...S, description: 'id, tên hoặc đường dẫn tập' }, limit: { type: 'integer' } } },
    write: false,
  },
  {
    name: 'get_stats',
    description: 'Số liệu học trong khoảng ngày YYYY-MM-DD (gồm cả hai đầu): lượt ôn, từ mới, tỉ lệ nhớ, phút học.',
    parameters: { type: 'object', properties: { from: S, to: S }, required: ['from', 'to'] },
    write: false,
  },
  {
    name: 'add_words',
    description:
      'Đề xuất thêm từ vào một tập. front = chỉ từ tiếng Nhật ("猫"), back = cách đọc · nghĩa tiếng Việt ("ねこ · con mèo"). ' +
      'Từ đã có được bỏ qua. Tập chưa có thì đặt createDeck=true.',
    parameters: {
      type: 'object',
      properties: {
        deck: { ...S, description: 'id, tên hoặc đường dẫn tập' },
        createDeck: { type: 'boolean' },
        words: {
          type: 'array',
          items: { type: 'object', properties: { front: S, back: S, tags: { type: 'array', items: S } }, required: ['front', 'back'] },
        },
      },
      required: ['deck', 'words'],
    },
    write: true,
  },
  {
    name: 'edit_word',
    description: 'Đề xuất sửa mặt trước hoặc mặt sau của một từ (id từ search_words). Tiến độ học giữ nguyên.',
    parameters: { type: 'object', properties: { id: S, front: S, back: S }, required: ['id'] },
    write: true,
  },
]

function dueCards(cards: CardRow[], notes: NoteRow[], decks: Deck[], now: number, dayEnd: number) {
  const deckOf = new Map(notes.map((n) => [n.id, n.deckId]))
  const active = new Map(decks.map((d) => [d.id, isActive(decks, d.id)]))
  const perDeck = new Map<string, number>()
  let due = 0
  let fresh = 0
  for (const c of cards) {
    const deck = deckOf.get(c.noteId)
    if (c.suspended || (c.buriedUntil !== null && c.buriedUntil > now) || deck === undefined || !active.get(deck)) continue
    if (c.state === 0) fresh++
    else if (c.due < dayEnd) {
      due++
      perDeck.set(deck, (perDeck.get(deck) ?? 0) + 1)
    }
  }
  return { due, fresh, perDeck }
}

async function overview(c: Ctx) {
  const [{ decks, settings }, notes, cards] = await Promise.all([readDecks(c), readNotes(c), readCards(c)])
  const today = studyDay(c.now, c.tz, settings.dayStartsAt)
  const start = dayStart(today, c.tz, settings.dayStartsAt)
  const end = dayStart(addDays(today, 1), c.tz, settings.dayStartsAt)
  const logs = await readLogs(c, start, end)
  const { due, fresh, perDeck } = dueCards(cards, notes, decks, c.now, end)
  const words = new Map<string, number>()
  for (const n of notes) words.set(n.deckId, (words.get(n.deckId) ?? 0) + 1)
  return {
    today,
    due,
    newWaiting: fresh,
    newPerDay: settings.newPerDay,
    reviewsToday: logs.filter((l) => l.srs).length,
    dailyGoal: settings.minDailyGoal,
    totalWords: notes.length,
    decks: decks
      .filter((d) => isActive(decks, d.id))
      .map((d) => ({ id: d.id, path: deckPath(decks, d.id), words: words.get(d.id) ?? 0, due: perDeck.get(d.id) ?? 0 }))
      .sort((a, b) => a.path.localeCompare(b.path, 'vi')),
  }
}

async function searchWords(c: Ctx, args: Args) {
  const [{ decks }, notes] = await Promise.all([readDecks(c), readNotes(c)])
  const q = fold(text(args, 'query', 200) ?? '')
  const ref = text(args, 'deck', 200)
  const deck = ref === undefined ? undefined : findDeck(decks, ref)
  if (ref !== undefined && !deck) throw badRequest(`Không có tập "${ref}".`)
  const inside = deck && subtreeIds(decks, [deck.id], { includeArchived: true })
  const limit = typeof args.limit === 'number' ? Math.min(50, Math.max(1, Math.floor(args.limit))) : 20
  const hits = notes.filter((n) => (!inside || inside.has(n.deckId)) && (q === '' || fold(`${n.front}\n${n.back}`).includes(q)))
  return {
    total: hits.length,
    words: hits.slice(0, limit).map((n) => ({
      id: n.id, deck: deckPath(decks, n.deckId), front: n.front, back: n.back, ...(n.tags.length ? { tags: n.tags } : {}), ...(n.starred ? { starred: true } : {}),
    })),
  }
}

const DAY = /^\d{4}-\d{2}-\d{2}$/
function range(args: Args): { from: string; to: string; days: string[] } {
  const { from, to } = args
  const ok = (v: unknown): v is string => typeof v === 'string' && DAY.test(v) && !Number.isNaN(Date.parse(v)) && addDays(v, 0) === v
  if (!ok(from) || !ok(to) || from > to) throw badRequest('from và to phải là ngày YYYY-MM-DD, from không sau to.')
  const n = (Date.parse(to) - Date.parse(from)) / DAY_MS + 1
  if (n > RANGE_MAX_DAYS) throw badRequest(`Khoảng ngày tối đa ${RANGE_MAX_DAYS} ngày.`)
  return { from, to, days: Array.from({ length: n }, (_, i) => addDays(from, i)) }
}

async function stats(c: Ctx, args: Args, settings: Settings) {
  const r = range(args)
  const at = (d: string) => dayStart(d, c.tz, settings.dayStartsAt)
  const logs = await readLogs(c, at(r.from), at(addDays(r.to, 1)))
  const perDay = new Map(r.days.map((d) => [d, 0]))
  for (const l of logs) {
    const d = studyDay(l.at, c.tz, settings.dayStartsAt)
    if (perDay.has(d)) perDay.set(d, perDay.get(d)! + 1)
  }
  const again = logs.filter((l) => l.rating === 1).length
  return {
    from: r.from,
    to: r.to,
    reviews: logs.length,
    newWords: logs.filter((l) => l.newNote).length,
    accuracyPct: logs.length === 0 ? null : Math.round((100 * (logs.length - again)) / logs.length),
    minutes: Math.round(logs.reduce((n, l) => n + Math.max(0, Math.min(l.ms, 5 * 60_000)), 0) / 60_000),
    daysStudied: [...perDay.values()].filter((n) => n > 0).length,
    perDay: r.days.map((date) => ({ date, value: perDay.get(date)! })),
  }
}

const list = (words: { front: string }[], n = 5) => words.slice(0, n).map((w) => w.front.split('\n')[0]).join(', ') + (words.length > n ? '…' : '')

async function proposeAdd(c: Ctx, args: Args) {
  const words = wordsArg(args)
  const ref = text(args, 'deck', 200, true)!
  const [{ decks }, notes] = await Promise.all([readDecks(c), readNotes(c)])
  const deck = findDeck(decks, ref)
  if (!deck && args.createDeck !== true) {
    throw badRequest(`Không có tập "${ref}". Các tập: ${decks.filter((d) => isActive(decks, d.id)).map((d) => deckPath(decks, d.id)).join('; ') || '(chưa có)'}.`)
  }
  const have = new Set(notes.map((n) => fold(n.front)))
  const seen = new Set<string>()
  const fresh = words.filter((w) => {
    const k = fold(w.front)
    if (have.has(k) || seen.has(k)) return false
    seen.add(k)
    return true
  })
  const skipped = words.filter((w) => !fresh.includes(w))
  if (fresh.length === 0) throw badRequest(`Các từ này đã có trong Kotoba: ${list(skipped)}.`)
  return {
    kind: 'addWords',
    title: `Thêm ${fresh.length} từ vào ${deck ? deckPath(decks, deck.id) : `tập mới "${ref}"`}`,
    details: [
      ...fresh.slice(0, 10).map((w) => `${w.front}: ${w.back}`),
      ...(fresh.length > 10 ? [`và ${fresh.length - 10} từ nữa`] : []),
      ...(skipped.length ? [`Bỏ qua vì đã có: ${list(skipped)}`] : []),
    ],
    input: { ...(deck ? { deckId: deck.id } : { newDeck: ref }), words: fresh },
  }
}

/** One whole record of the account, as the device sent it. */
async function record(c: Ctx, tbl: string, id: string): Promise<{ data: Record<string, unknown>; mod: number } | undefined> {
  const [rows] = await query(c.db, [
    { sql: `SELECT data, mod ${LIVE}? AND id = ? AND json_valid(data)`, args: [c.account, tbl, id] },
  ])
  return rows.length ? { data: JSON.parse(String(rows[0][0])) as Record<string, unknown>, mod: Number(rows[0][1]) } : undefined
}

async function proposeEdit(c: Ctx, args: Args) {
  const id = text(args, 'id', 200, true)!
  const found = await record(c, 'notes', id)
  if (!found) throw badRequest('Không có từ với id này. Hãy dùng search_words để lấy id.')
  const note = found.data as unknown as Note
  const front = text(args, 'front', FACE_MAX) ?? note.front
  const back = text(args, 'back', FACE_MAX) ?? note.back
  if (front === note.front && back === note.back) throw badRequest('Không có gì để sửa.')
  return {
    kind: 'editWord',
    title: `Sửa từ ${note.front.split('\n')[0]}`,
    details: [...(front !== note.front ? [`Mặt trước: ${note.front} → ${front}`] : []), ...(back !== note.back ? [`Mặt sau: ${note.back} → ${back}`] : [])],
    input: { id, front, back, expectedMod: found.mod },
  }
}

async function call(c: Ctx, tool: unknown, args: Args) {
  if (tool === 'get_overview') return { type: 'data', data: await overview(c) }
  if (tool === 'search_words') return { type: 'data', data: await searchWords(c, args) }
  if (tool === 'get_stats') return { type: 'data', data: await stats(c, args, (await readDecks(c)).settings) }
  if (tool === 'add_words') return { type: 'proposal', proposal: await proposeAdd(c, args) }
  if (tool === 'edit_word') return { type: 'proposal', proposal: await proposeEdit(c, args) }
  throw new HttpError(404, 'not_found', `Không có công cụ ${String(tool).slice(0, 64)}.`)
}

// ---- writing ----

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** A UUID made from `seed`, so the same confirmed proposal always makes the same records. */
async function uuidOf(seed: string): Promise<string> {
  const b = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(seed))).slice(0, 16)
  b[6] = (b[6] & 0x0f) | 0x80
  b[8] = (b[8] & 0x3f) | 0x80
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

const save = (c: Ctx, rows: PushRow[]) => saveRows(c.db, c.account, rows, accountMaxRows(c.env))

async function addWords(c: Ctx, input: Args, key: string) {
  const words = wordsArg(input)
  const ids = await Promise.all(words.map(async (_, i) => ({ note: await uuidOf(`${key}:note:${i}`), card: await uuidOf(`${key}:card:${i}`) })))
  const { decks, settings } = await readDecks(c)
  const newDeck = text(input, 'newDeck', 200)
  const rows: PushRow[] = []
  let deckId: string
  if (newDeck !== undefined) {
    deckId = await uuidOf(`${key}:deck`)
    const deck: Deck = { id: deckId, name: newDeck, archived: false, createdAt: c.now }
    rows.push({ tbl: 'decks', id: deckId, data: deck, mod: c.now, deleted: false })
  } else {
    deckId = text(input, 'deckId', 200, true)!
    if (!isActive(decks, deckId)) throw new HttpError(409, 'conflict', 'Tập này không còn nữa. Hãy hỏi lại.')
  }
  const answer = {
    message: `Đã thêm ${words.length} từ. Từ mới hiện trong Kotoba sau lần đồng bộ kế tiếp.`,
    href: `/#/decks/${deckId}`,
    undo: { kind: 'addWords', input: { noteIds: ids.map((x) => x.note), cardIds: ids.map((x) => x.card), ...(newDeck !== undefined ? { deckId } : {}) } },
  }
  // Sent before (the hub retried): already saved, and maybe edited or studied since. Leave it as it is.
  const [sent] = await query(c.db, [
    { sql: "SELECT 1 FROM kotoba_account_records WHERE account = ? AND tbl = 'notes' AND id = ?", args: [c.account, ids[0].note] },
  ])
  if (sent.length > 0) return answer
  const scheduler = createScheduler(settings)
  // Cards first: the replay check above looks at the first note, so it must not be saved before the rest.
  words.forEach((_, i) => {
    const card: Card = { id: ids[i].card, noteId: ids[i].note, fsrs: scheduler.newCard(c.now), suspended: false }
    rows.push({ tbl: 'cards', id: card.id, data: card, mod: c.now, deleted: false })
  })
  for (let i = words.length - 1; i >= 0; i--) {
    const w = words[i]
    // One ms apart, so the words come up for study in the order given.
    const at = c.now + i
    const note: Note = { id: ids[i].note, deckId, front: w.front, back: w.back, tags: w.tags, source: 'agent', createdAt: at, updatedAt: at }
    rows.push({ tbl: 'notes', id: note.id, data: note, mod: c.now, deleted: false })
  }
  await save(c, rows)
  return answer
}

async function editWord(c: Ctx, input: Args) {
  const id = text(input, 'id', 200, true)!
  const front = text(input, 'front', FACE_MAX, true)!
  const back = text(input, 'back', FACE_MAX, true)!
  const found = await record(c, 'notes', id)
  if (!found) throw new HttpError(409, 'conflict', 'Từ này không còn nữa.')
  const note = found.data as unknown as Note
  if (note.front !== front || note.back !== back) {
    if (found.mod !== input.expectedMod) throw new HttpError(409, 'conflict', 'Từ này vừa được sửa ở nơi khác. Hãy hỏi lại.')
    // Newer than the copy here even when that device's clock runs ahead.
    const mod = Math.max(c.now, found.mod + 1)
    await save(c, [{ tbl: 'notes', id, data: { ...note, front, back, updatedAt: c.now }, mod, deleted: false }])
    return {
      message: 'Đã sửa từ.',
      href: `/#/notes/${id}`,
      undo: { kind: 'editWord', input: { id, front: note.front, back: note.back, expectedMod: mod } },
    }
  }
  return { message: 'Đã sửa từ.', href: `/#/notes/${id}` }
}

const idsArg = (v: unknown): string[] => {
  if (!Array.isArray(v) || v.length === 0 || v.length > WORDS_MAX || !v.every((x) => typeof x === 'string' && UUID.test(x))) {
    throw badRequest('Mã hoàn tác không hợp lệ.')
  }
  return v as string[]
}

/** Takes back words the hub added, while they are as it left them: not studied, not edited. */
async function undoAdd(c: Ctx, input: Args) {
  const noteIds = idsArg(input.noteIds)
  const cardIds = idsArg(input.cardIds)
  const [notes, cards] = await Promise.all([
    Promise.all(noteIds.map((id) => record(c, 'notes', id))),
    Promise.all(cardIds.map((id) => record(c, 'cards', id))),
  ])
  const live = notes.filter((n) => n !== undefined)
  if (live.length === 0) return { message: 'Các từ này đã được xóa.' }
  const touched =
    live.some((n) => n.data.source !== 'agent' || n.data.updatedAt !== n.data.createdAt) ||
    cards.some((k) => k && (!noteIds.includes(String(k.data.noteId)) || (k.data as unknown as Card).fsrs.state !== 0))
  if (touched) throw new HttpError(409, 'conflict', 'Có từ đã được học hoặc sửa nên không hoàn tác được. Hãy xóa trong Kotoba.')
  const gone = (tbl: PushRow['tbl'], id: string, mod: number): PushRow => ({ tbl, id, data: null, mod: Math.max(c.now, mod + 1), deleted: true })
  const rows = [
    ...cards.flatMap((k, i) => (k ? [gone('cards', cardIds[i], k.mod)] : [])),
    ...notes.flatMap((n, i) => (n ? [gone('notes', noteIds[i], n.mod)] : [])),
  ]
  // The deck made for them goes too, unless something else is in it by now.
  const deckId = text(input, 'deckId', 200)
  const deck = deckId === undefined ? undefined : await record(c, 'decks', deckId)
  if (deckId !== undefined && deck) {
    const [[others], [children]] = await query(c.db, [
      { sql: `SELECT COUNT(*) ${LIVE}'notes' AND json_valid(data) AND json_extract(data, '$.deckId') = ?`, args: [c.account, deckId] },
      { sql: `SELECT COUNT(*) ${LIVE}'decks' AND json_valid(data) AND json_extract(data, '$.parentId') = ?`, args: [c.account, deckId] },
    ])
    if (Number(others[0]) === live.length && Number(children[0]) === 0) rows.push(gone('decks', deckId, deck.mod))
  }
  await save(c, rows)
  return { message: `Đã hoàn tác: bỏ ${live.length} từ vừa thêm.` }
}

// ---- the report ----

async function summary(c: Ctx, args: Args) {
  const [{ decks, settings }, notes, cards] = await Promise.all([readDecks(c), readNotes(c), readCards(c)])
  const s = await stats(c, args, settings)
  const today = studyDay(c.now, c.tz, settings.dayStartsAt)
  const { due, perDeck } = dueCards(cards, notes, decks, c.now, dayStart(addDays(today, 1), c.tz, settings.dayStartsAt))
  return {
    today,
    headline: [
      { label: 'Thẻ đến hạn', value: String(due), hint: 'Hôm nay', ...(due > 0 ? {} : { tone: 'good' }) },
      { label: 'Lượt ôn', value: String(s.reviews), hint: `${s.minutes} phút` },
      { label: 'Từ mới', value: String(s.newWords), hint: `Tổng ${notes.length} từ` },
      { label: 'Tỉ lệ nhớ', value: s.accuracyPct === null ? '–' : `${s.accuracyPct}%`, hint: `Học ${s.daysStudied}/${s.perDay.length} ngày` },
    ],
    breakdown: {
      title: 'Thẻ đến hạn theo tập',
      items: [...perDeck].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([id, n]) => ({ label: deckPath(decks, id), value: n, text: `${n} thẻ` })),
    },
    daily: { title: 'Lượt ôn mỗi ngày', unit: 'lượt', points: s.perDay },
    notices: due > 0 ? [{ text: `${due} thẻ đến hạn hôm nay.`, href: '/', tone: 'info' }] : [],
  }
}

function timeZone(v: unknown): string {
  if (v === undefined) return DEFAULT_TZ
  try {
    if (typeof v !== 'string') throw new RangeError()
    wallClock(0, v)
    return v
  } catch {
    throw badRequest('tz phải là múi giờ IANA, ví dụ Asia/Tokyo.')
  }
}

export function handleAgent(request: Request, deps: Deps): Promise<Response> {
  return endpoint(request, BODY_MAX, async (body) => {
    const { db, account } = await agentAccount(request, deps)
    if (!isObject(body)) throw badRequest('Send { op, … }.')
    const c: Ctx = { db, account, now: deps.now?.() ?? Date.now(), tz: timeZone(body.tz), env: deps.env }
    const input = isObject(body.input) ? body.input : {}
    switch (body.op) {
      case 'manifest': {
        const { decks, settings } = await readDecks(c)
        const paths = decks.filter((d) => isActive(decks, d.id)).map((d) => deckPath(decks, d.id))
        return json(200, {
          protocol: PROTOCOL,
          app: { id: 'kotoba', name: 'Kotoba', description: 'Học từ vựng tiếng Nhật, thẻ ôn ngắt quãng' },
          today: studyDay(c.now, c.tz, settings.dayStartsAt),
          instructions:
            'Kotoba giữ từ vựng tiếng Nhật trong các tập. Thêm từ: front chỉ có từ tiếng Nhật, back là cách đọc · nghĩa tiếng Việt. ' +
            'Người dùng không nói tập nào thì chọn tập hợp nhất và nói rõ. Không chấm điểm ôn, không xóa từ: việc đó làm trong app. ' +
            `Các tập: ${paths.slice(0, 80).join('; ') || '(chưa có)'}`,
          tools: TOOLS,
        })
      }
      case 'call':
        return json(200, await call(c, body.tool, isObject(body.args) ? body.args : {}))
      case 'execute': {
        const key = body.idempotencyKey
        if (typeof key !== 'string' || !UUID.test(key)) throw badRequest('idempotencyKey phải là UUID.')
        if (body.kind === 'addWords') return json(200, await addWords(c, input, key))
        if (body.kind === 'editWord') return json(200, await editWord(c, input))
        throw badRequest('Không có thao tác này.')
      }
      case 'undo':
        if (body.kind === 'addWords') return json(200, await undoAdd(c, input))
        if (body.kind === 'editWord') {
          await editWord(c, input)
          return json(200, { message: 'Đã hoàn tác: trả lại nội dung cũ.' })
        }
        throw badRequest('Không có thao tác này.')
      case 'summary':
        return json(200, await summary(c, body))
      default:
        throw badRequest('op must be "manifest", "call", "execute", "undo" or "summary".')
    }
  })
}
