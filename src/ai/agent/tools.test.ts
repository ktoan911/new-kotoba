import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getAccount, page, setAccount } from '../../account/account'
import { createDb, setDb, type KotobaDB } from '../../db/db'
import { createDeck } from '../../db/decks'
import { addNote } from '../../db/notes'
import { getSettings } from '../../db/settings'
import { newId } from '../../lib/ids'
import type { KanjiEntry } from '../../lib/kanji/dict'
import { fakeAccountServer } from '../../sync/fakeAccountServer'
import { resetSyncForTest } from '../../sync/sync'
import { grade } from '../../db/study'
import { TOOL_BY_NAME, ToolInputError, type Args } from './tools'

vi.mock('../../lib/download', () => ({ downloadText: vi.fn() }))
vi.mock('../../lib/kanji/dict', async (orig) => ({
  ...(await orig<typeof import('../../lib/kanji/dict')>()),
  loadKanjiDict: async () => new Map<string, KanjiEntry>([
    ['校', {
      source: 'mazii',
      kanji: '校', level: '5', han_viet: 'GIÁO, HIỆU, HÀO', onyomi: 'コウ キョウ', kunyomi: null,
      meaning: 'trường học\nVD: 校倉 (<i>azekura</i>)', stroke_count: '10', composition: [{ kanji: '木', han_viet: 'MỘC' }],
      examples: [{ word: '学校', reading: 'がっこう', han_viet: 'HỌC HIỆU', meaning: 'trường học' }],
      top_comments: [{ username: 'An', content: 'Mẹo nhớ', like: 2, dislike: 0 }],
    }],
    ['嘘', {
      source: 'kanjidic2', kanji: '嘘', level: null, han_viet: 'HƯ', onyomi: 'キョ コ', kunyomi: 'うそ ふ.く',
      meaning: 'lie\nfalsehood', stroke_count: '14', composition: [], examples: [], top_comments: [],
    }],
  ]),
}))

let d: KotobaDB
const run = (name: string, args: Args) => TOOL_BY_NAME.get(name)!.run(args, d)
const kind = (name: string, args: Args) => TOOL_BY_NAME.get(name)!.kind(args)
const confirm = (name: string, args: Args) => TOOL_BY_NAME.get(name)!.confirm!(args, d)

beforeEach(() => {
  d = createDb(`t-${newId()}`)
  localStorage.clear()
})

async function n5() {
  const deck = await createDeck(d, { name: 'N5' })
  const cat = await addNote(d, deck.id, { front: '猫', back: 'ねこ · con mèo' })
  const dog = await addNote(d, deck.id, { front: '犬', back: 'いぬ · con chó' })
  return { deck, cat, dog }
}

describe('Trợ lý tools', () => {
  it('every tool has a JSON Schema object for its arguments and a known kind', () => {
    for (const [name, t] of TOOL_BY_NAME) {
      expect(t.spec.function.name).toBe(name)
      expect(t.spec.function.parameters).toMatchObject({ type: 'object' })
      expect(['read', 'write', 'danger']).toContain(t.kind({}))
    }
  })

  it('add_cards adds to a deck by name, creating it (and its parent path) when missing', async () => {
    const r = await run('add_cards', { deckName: 'N4 › Bài 1', cards: [{ front: '猫', back: 'ねこ · con mèo', tags: ['động vật'] }, { front: '犬', back: 'いぬ' }] })
    expect(r.done).toBe('Tạo tập N4 › Bài 1 · Thêm 2 thẻ vào N4 › Bài 1: 猫, 犬')
    const decks = await d.decks.toArray()
    expect(decks.map((x) => x.name).sort()).toEqual(['Bài 1', 'N4'])
    const notes = await d.notes.toArray()
    expect(notes.map((n) => [n.front, n.back, n.tags])).toEqual(
      expect.arrayContaining([['猫', 'ねこ · con mèo', ['động vật']], ['犬', 'いぬ', []]]),
    )
    expect(await d.cards.count()).toBe(2)
  })

  it('add_cards và import_text báo từ đã có ở tập nào', async () => {
    await n5()
    const r = await run('add_cards', { deckName: 'N4', cards: [{ front: '猫', back: 'ねこ' }, { front: '魚', back: 'さかな' }] })
    expect(r.done).toBe('Tạo tập N4 · Thêm 2 thẻ vào N4: 猫, 魚 · Lưu ý, đã có sẵn: 猫 ở N5')
    expect(r.data).toMatchObject({ alreadyIn: [{ front: '猫', decks: 'N5' }] })
    const i = await run('import_text', { deckName: 'N3', text: '猫\tねこ\n馬\tうま' })
    expect(i.done).toContain('Lưu ý, đã có sẵn: 猫 ở N4, N5')
  })

  it('add_cards into an existing deck by id; a card without a back is refused and nothing is written', async () => {
    const { deck } = await n5()
    await expect(run('add_cards', { deckId: deck.id, cards: [{ front: '鳥', back: 'とり' }, { front: '魚' }] })).rejects.toThrow(ToolInputError)
    expect(await d.notes.count()).toBe(2)
    await run('add_cards', { deckId: deck.id, cards: [{ front: '鳥', back: 'とり' }] })
    expect(await d.notes.count()).toBe(3)
    await expect(run('add_cards', { deckId: 'nope', cards: [{ front: 'a', back: 'b' }] })).rejects.toThrow('Không có tập')
  })

  it('search_cards finds by text, deck and filter, with ids', async () => {
    const { deck, cat } = await n5()
    const other = await createDeck(d, { name: 'Khác' })
    await addNote(d, other.id, { front: '猫舌', back: 'ねこじた' })
    await run('card_action', { action: 'star', ids: [cat.id] })
    const r = (await run('search_cards', { query: 'mèo' })).data as { total: number; cards: { id: string; deck: string; starred?: boolean }[] }
    expect(r.total).toBe(1)
    expect(r.cards[0]).toMatchObject({ id: cat.id, deck: 'N5', starred: true })
    expect(((await run('search_cards', { query: '猫', deckId: deck.id })).data as { total: number }).total).toBe(1)
    expect(((await run('search_cards', { filter: 'starred' })).data as { total: number }).total).toBe(1)
    expect(((await run('search_cards', { filter: 'new' })).data as { total: number }).total).toBe(3)
    await expect(run('search_cards', { filter: 'odd' })).rejects.toThrow(ToolInputError)
  })

  it('edit_cards changes only the given faces', async () => {
    const { cat } = await n5()
    const r = await run('edit_cards', { edits: [{ id: cat.id, back: 'ねこ · con mèo (động vật)' }] })
    expect(r.done).toBe('Sửa 1 thẻ: 猫')
    expect(await d.notes.get(cat.id)).toMatchObject({ front: '猫', back: 'ねこ · con mèo (động vật)' })
    await expect(run('edit_cards', { edits: [{ id: 'missing', front: 'x' }] })).rejects.toThrow('Không có thẻ')
  })

  it('card_action stars, suspends, moves, tags and grades; grading, delete and reset are danger with a summary', async () => {
    const { cat, dog } = await n5()
    const ids = [cat.id, dog.id]
    expect((await run('card_action', { action: 'star', ids })).done).toBe('Gắn sao 2 thẻ: 猫, 犬')
    expect((await d.notes.get(cat.id))?.starredAt).toBeTypeOf('number')
    await run('card_action', { action: 'suspend', ids: [dog.id] })
    expect((await d.cards.where('noteId').equals(dog.id).first())?.suspended).toBe(true)
    const target = await createDeck(d, { name: 'Ôn' })
    await run('card_action', { action: 'move', ids: [cat.id], deckId: target.id })
    expect((await d.notes.get(cat.id))?.deckId).toBe(target.id)
    await run('card_action', { action: 'add_tags', ids: [cat.id], tags: ['khó'] })
    expect((await d.notes.get(cat.id))?.tags).toEqual(['khó'])
    await run('card_action', { action: 'mark_unknown', ids: [cat.id] })
    expect(await d.reviewLogs.count()).toBe(1)

    expect(kind('card_action', { action: 'delete' })).toBe('danger')
    expect(kind('card_action', { action: 'reset_progress' })).toBe('danger')
    expect(kind('card_action', { action: 'mark_known' })).toBe('danger')
    expect(await confirm('card_action', { action: 'mark_known', ids })).toBe('Chấm Đã thuộc 2 thẻ (ghi vào lịch ôn như khi học): 猫, 犬')
    expect(kind('card_action', { action: 'star' })).toBe('write')
    expect(await confirm('card_action', { action: 'delete', ids })).toBe('Xóa 2 thẻ (cả tiến độ học): 猫, 犬')
    await run('card_action', { action: 'delete', ids })
    expect(await d.notes.count()).toBe(0)
  })

  it('deck_action creates, renames, archives, sets starred-only; delete and merge are danger', async () => {
    const { deck } = await n5()
    const created = (await run('deck_action', { action: 'create', name: 'Bài 2', parentId: deck.id })).data as { deckId: string; path: string }
    expect(created.path).toBe('N5 › Bài 2')
    await run('deck_action', { action: 'rename', deckId: created.deckId, name: 'Bài hai' })
    expect((await d.decks.get(created.deckId))?.name).toBe('Bài hai')
    await run('deck_action', { action: 'archive', deckId: created.deckId })
    expect((await d.decks.get(created.deckId))?.archived).toBe(true)
    await run('deck_action', { action: 'starred_only', deckId: deck.id, days: 3 })
    expect((await d.decks.get(deck.id))?.starredOnlyUntil).toBeGreaterThan(Date.now())
    await expect(run('deck_action', { action: 'starred_only', deckId: deck.id, days: 99 })).rejects.toThrow(ToolInputError)
    await run('deck_action', { action: 'set_new_per_day', deckId: deck.id, newPerDay: 5 })
    expect((await d.decks.get(deck.id))?.newPerDay).toBe(5)

    expect(kind('deck_action', { action: 'delete' })).toBe('danger')
    expect(kind('deck_action', { action: 'merge' })).toBe('danger')
    expect(await confirm('deck_action', { action: 'delete', deckId: deck.id })).toBe(
      'Xóa tập "N5" và 2 thẻ trong đó (cả tập con và tiến độ học)',
    )
    await run('deck_action', { action: 'delete', deckId: deck.id })
    expect(await d.decks.get(deck.id)).toBeUndefined()
    expect(await d.notes.count()).toBe(0)
  })

  it('import_text splits pasted lines like the Import screen, into a new deck', async () => {
    const r = await run('import_text', { text: '猫\tねこ\n犬\tいぬ', deckName: 'Dán' })
    expect(r.data).toMatchObject({ deck: 'Dán', added: 2, duplicate: 0 })
    expect(r.done).toBe('Tạo tập Dán · Nhập vào Dán: 2 mới, 0 cập nhật, 0 trùng, 0 thiếu mặt')
    // Again into the same deck: the same lines are duplicates, a changed back updates the card.
    const again = await run('import_text', { text: '猫\tねこ\n犬\tいぬ · con chó', deckName: 'Dán' })
    expect(again.data).toMatchObject({ added: 0, updated: 1, duplicate: 1 })
    expect(await d.notes.count()).toBe(2)
  })

  it('update_settings changes known settings and refuses unknown keys or bad values', async () => {
    await run('update_settings', { changes: { newPerDay: 15, theme: 'dark' } })
    expect(await getSettings(d)).toMatchObject({ newPerDay: 15, theme: 'dark' })
    await expect(run('update_settings', { changes: { notificationsEnabled: true } })).rejects.toThrow('Không đổi được')
    await expect(run('update_settings', { changes: { theme: 'pink' } })).rejects.toThrow('Giá trị không hợp lệ')
    await expect(run('update_settings', { changes: { selectedDeckIds: ['nope'] } })).rejects.toThrow('Không có tập')
  })

  it('study_action adds the N5 sample and more new words', async () => {
    expect((await run('study_action', { action: 'add_sample_n5' })).done).toBe('Thêm bộ mẫu N5')
    expect(await d.notes.count()).toBe(15)
    expect((await run('study_action', { action: 'more_new' })).done).toBe('Thêm 10 từ mới cho hôm nay')
  })

  it('data_action: wipe_all and sign_out are danger', async () => {
    await n5()
    expect(kind('data_action', { action: 'wipe_all' })).toBe('danger')
    expect(kind('data_action', { action: 'sign_out' })).toBe('danger')
    expect(await confirm('data_action', { action: 'sign_out' })).toBe('Đăng xuất khỏi tài khoản trên máy này')
    expect(kind('data_action', { action: 'download_backup' })).toBe('write')
    expect((await run('data_action', { action: 'sync_now' })).data).toMatchObject({ error: expect.stringContaining('chưa đăng nhập') })
    expect((await run('data_action', { action: 'download_backup' })).done).toBe('Tải file sao lưu')
    await run('data_action', { action: 'wipe_all' })
    expect(await d.notes.count()).toBe(0)
  })

  it('data_action: sign_out forgets the account and starts the app again; sync_now syncs with the account', async () => {
    const server = fakeAccountServer()
    resetSyncForTest(server.fetch)
    setDb(d)
    await n5()
    const token = server.create('mật khẩu')
    setAccount({ token, legacy: false })
    expect((await run('data_action', { action: 'sync_now' })).done).toBe('Đồng bộ ngay')
    expect(server.tablesOf(token)).toContain('notes')

    const real = page.reload
    page.reload = vi.fn()
    try {
      expect((await run('data_action', { action: 'sign_out' })).done).toBe('Đăng xuất')
      expect(getAccount()).toBeNull()
      expect(page.reload).toHaveBeenCalledTimes(1)
    } finally {
      page.reload = real
    }
  })

  it('lookup_kanji distinguishes both languages without passing community comments to the model', async () => {
    expect((await run('lookup_kanji', { text: '学校嘘' })).data).toEqual([
      { char: '学', found: false },
      {
        char: '校', hanViet: ['giáo', 'hiệu', 'hào'], on: ['コウ', 'キョウ'], kun: [], meanings: ['trường học', 'VD: 校倉 (azekura)'],
        meaningLanguage: 'vi', strokes: 10, jlpt: 'N5', composition: [{ kanji: '木', han_viet: 'MỘC' }],
      },
      {
        char: '嘘', hanViet: ['hư'], on: ['キョ', 'コ'], kun: ['うそ', 'ふ.く'], meanings: ['lie', 'falsehood'],
        meaningLanguage: 'en', strokes: 14, jlpt: null, composition: [],
      },
    ])
  })

  it('open_screen gives the route; get_overview lists decks', async () => {
    const { deck, cat } = await n5()
    expect((await run('open_screen', { screen: 'deck', deckId: deck.id })).navigate).toBe(`/decks/${deck.id}`)
    expect((await run('open_screen', { screen: 'card', id: cat.id })).navigate).toBe(`/notes/${cat.id}`)
    expect((await run('open_screen', { screen: 'practice_sentence', ids: [cat.id] })).navigate).toBe(`/luyen?words=${cat.id}`)
    expect((await run('open_screen', { screen: 'settings' })).navigate).toBe('/settings')
    await expect(run('open_screen', { screen: 'deck' })).rejects.toThrow('Cần deckId')
    const overview = (await run('get_overview', {})).data as { decks: { id: string; path: string; cards: number }[] }
    expect(overview.decks).toEqual([expect.objectContaining({ id: deck.id, path: 'N5', cards: 2 })])
  })

  it("get_roadmap gives today's plan of the one deck studied, and says why there is none otherwise", async () => {
    const { deck, cat } = await n5()
    const r = (await run('get_roadmap', {})).data as Record<string, unknown>
    expect(r).toMatchObject({ deckId: deck.id, deck: 'N5', running: true, newPerSession: 10, learningDaysLeft: 1, stages: { new: 2 } })
    expect(r.today).toMatchObject({ session: 1, done: false })
    const steps = (r.today as { steps: { step: string; left?: { id: string; front: string }[] }[] }).steps
    expect(steps.map((s) => s.step)).toEqual(['review', 'new'])
    expect(steps[1].left).toContainEqual({ id: cat.id, front: '猫' })

    const other = await createDeck(d, { name: 'Khác' })
    expect((await run('get_roadmap', {})).data).toMatchObject({ running: false })
    expect((await run('get_roadmap', { deckId: other.id })).data).toMatchObject({ running: false, why: 'Not the only deck studied now.' })
  })

  it('deck_action turns the Lộ trình off and on and sets its words; a new limit says which number wins', async () => {
    const { deck } = await n5()
    await run('get_roadmap', {})
    const note = async () => ((await run('update_settings', { changes: { newPerDay: 15 } })).data as { roadmap?: { newPerSession: number; note: string } }).roadmap
    expect(await note()).toMatchObject({ newPerSession: 15, note: expect.stringContaining('next study day') })
    const r = await run('deck_action', { action: 'set_roadmap_batch', deckId: deck.id, newPerDay: 20 })
    expect(r.done).toBe('Lộ trình của N5: 20 từ mới mỗi buổi, từ buổi sau')
    expect(await note()).toMatchObject({ newPerSession: 20, note: expect.stringContaining('set_roadmap_batch') })
    await expect(run('deck_action', { action: 'set_roadmap_batch', deckId: deck.id, newPerDay: 99 })).rejects.toThrow(ToolInputError)
    await expect(run('deck_action', { action: 'set_roadmap_batch', deckId: deck.id })).rejects.toThrow('Cần newPerDay')
    await run('deck_action', { action: 'roadmap_off', deckId: deck.id })
    expect(await note()).toBeUndefined()
    expect((await run('get_roadmap', {})).data).toMatchObject({ running: false, why: 'Turned off for this deck.' })
    await run('deck_action', { action: 'roadmap_on', deckId: deck.id })
    expect((await run('get_roadmap', {})).data).toMatchObject({ running: true })
  })

  it('deck_action gather keeps the decks as subdecks; merging them for good is danger', async () => {
    const a = await createDeck(d, { name: 'Bài 1' })
    const b = await createDeck(d, { name: 'Bài 2' })
    const args = { action: 'gather', deckIds: [a.id, b.id], name: 'N4' }
    expect(kind('deck_action', args)).toBe('write')
    expect(kind('deck_action', { ...args, mode: 'merge' })).toBe('danger')
    expect(await confirm('deck_action', { ...args, mode: 'merge' })).toContain('Gộp hẳn "Bài 1", "Bài 2" vào tập mới "N4"')
    const r = await run('deck_action', args)
    expect(r.done).toBe('Gom 2 tập vào tập mới N4')
    expect((await d.decks.get(a.id))?.parentId).toBe((r.data as { deckId: string }).deckId)
    await expect(run('deck_action', { ...args, deckIds: [a.id] })).rejects.toThrow('ít nhất hai')
  })

  it('get_weekly_report sums up a week', async () => {
    const { cat } = await n5()
    await grade(d, (await d.cards.where('noteId').equals(cat.id).first())!.id, 3, { durationMs: 1000 })
    expect((await run('get_weekly_report', {})).data).toMatchObject({ daysStudied: 1, reviews: 1, newWords: 1, accuracy: 1, newWordList: ['猫'] })
    expect((await run('get_weekly_report', { weeksAgo: 1 })).data).toMatchObject({ reviews: 0, accuracy: null })
  })

  it('lookup_word searches the offline dictionary and says which deck has the word', async () => {
    const deck = await createDeck(d, { name: 'N5' })
    expect((await run('lookup_word', { text: 'がっこう' })).data).toEqual({
      words: [{ word: '学校', reading: 'がっこう', hanViet: 'HỌC HIỆU', back: 'がっこう · trường học' }],
    })
    await addNote(d, deck.id, { front: '学校', back: 'がっこう · trường học' })
    expect((await run('lookup_word', { text: 'trường học' })).data).toMatchObject({ words: [{ word: '学校', inDeck: 'N5' }] })
    expect((await run('lookup_word', { text: '電車' })).data).toEqual({ words: [] })
  })

  it('open_screen reaches Tra từ, Báo cáo tuần, Lộ trình and Nhập vai with words', async () => {
    const { deck, cat } = await n5()
    const nav = async (args: Args) => (await run('open_screen', args)).navigate
    expect(await nav({ screen: 'lookup', text: '学校' })).toBe(`/tra-tu?q=${encodeURIComponent('学校')}`)
    expect(await nav({ screen: 'weekly_report' })).toBe('/bao-cao-tuan')
    expect(await nav({ screen: 'roadmap', deckId: deck.id })).toBe(`/lo-trinh/${deck.id}`)
    expect(await nav({ screen: 'practice_roleplay', ids: [cat.id] })).toBe(`/luyen?mode=roleplay&words=${cat.id}`)
    expect((await run('study_action', { action: 'more_new', count: 25 })).done).toBe('Thêm 25 từ mới cho hôm nay')
  })
})
