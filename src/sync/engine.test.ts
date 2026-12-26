import { describe, expect, it } from 'vitest'
import { restoreBackup, exportBackup, wipeAll } from '../db/backup'
import { createDb, type KotobaDB } from '../db/db'
import { createDeck } from '../db/decks'
import { addNote, deleteNotes, updateNote } from '../db/notes'
import { getMeta, getSettings, saveSettings, setMeta } from '../db/settings'
import { newId } from '../lib/ids'
import { fakeTurso } from '../test/fakeTurso'
import { SyncEngine, SyncStateDb, type PushRow, type Remote, type RemoteRow } from './engine'
import { tursoRemote } from './turso'

const CFG = { url: 'libsql://kotoba-me.aws-ap-northeast-1.turso.io', token: 'secret' }

interface Device {
  db: KotobaDB
  engine: SyncEngine
  remote: Remote
}

let time = 1_000

async function device(server: ReturnType<typeof fakeTurso>): Promise<Device> {
  const db = createDb(`t-${newId()}`)
  const engine = new SyncEngine(db, new SyncStateDb(`s-${newId()}`), () => time)
  engine.enable()
  await engine.reset()
  return { db, engine, remote: tursoRemote(CFG, server.fetch) }
}

const sync = (d: Device) => d.engine.sync(d.remote)

/** Lets the hooks' writes (after each commit) land. */
const settle = () => new Promise((r) => setTimeout(r, 20))

async function fronts(d: Device): Promise<string[]> {
  return (await d.db.notes.toArray()).map((n) => n.front).sort()
}

describe('SyncEngine with a Turso database', () => {
  it('gives a second device the decks, notes, cards and logs of the first', async () => {
    const server = fakeTurso()
    const pc = await device(server)
    const deck = await createDeck(pc.db, { name: 'N2' })
    await addNote(pc.db, deck.id, { front: '潰す', back: 'つぶす' })
    await addNote(pc.db, deck.id, { front: '粗末', back: 'そまつ' })
    await settle()
    expect(await sync(pc)).toEqual({ pushed: 5, pulled: 0 })

    const phone = await device(server)
    expect(await sync(phone)).toEqual({ pushed: 0, pulled: 5 })
    expect(await fronts(phone)).toEqual(['潰す', '粗末'])
    expect(await phone.db.cards.count()).toBe(2)
    expect((await phone.db.decks.get(deck.id))?.name).toBe('N2')
  })

  it('carries edits and deletes both ways, and the later change wins', async () => {
    const server = fakeTurso()
    const pc = await device(server)
    const phone = await device(server)
    const deck = await createDeck(pc.db, { name: 'N2' })
    const note = await addNote(pc.db, deck.id, { front: '用意', back: 'chuẩn bị' })
    const other = await addNote(pc.db, deck.id, { front: '強盗', back: 'cướp' })
    await settle()
    await sync(pc)
    await sync(phone)

    time = 2_000
    await updateNote(phone.db, note.id, { back: 'sự chuẩn bị' })
    time = 3_000
    await updateNote(pc.db, note.id, { back: 'chuẩn bị (mới hơn)' })
    await deleteNotes(phone.db, [other.id])
    await settle()
    await sync(phone)
    await sync(pc)
    await sync(phone)

    for (const d of [pc, phone]) {
      expect((await d.db.notes.get(note.id))?.back).toBe('chuẩn bị (mới hơn)')
      expect(await d.db.notes.get(other.id)).toBeUndefined()
      expect(await d.db.cards.where('noteId').equals(other.id).count()).toBe(0)
    }
  })

  it('does not send back what it pulled', async () => {
    const server = fakeTurso()
    const pc = await device(server)
    const deck = await createDeck(pc.db, { name: 'N2' })
    await addNote(pc.db, deck.id, { front: '迷い', back: 'mê muội' })
    await settle()
    await sync(pc)
    const phone = await device(server)
    await sync(phone)
    await settle()
    expect(await sync(phone)).toEqual({ pushed: 0, pulled: 0 })
  })

  it('keeps changes made offline and sends them once the network is back', async () => {
    const server = fakeTurso()
    const pc = await device(server)
    const deck = await createDeck(pc.db, { name: 'N2' })
    await settle()
    server.setOnline(false)
    await addNote(pc.db, deck.id, { front: '見つめる', back: 'nhìn chằm chằm' })
    await settle()
    await expect(sync(pc)).rejects.toThrow('Không kết nối được Turso')
    server.setOnline(true)
    expect((await sync(pc)).pushed).toBe(3)
    const phone = await device(server)
    await sync(phone)
    expect(await fronts(phone)).toEqual(['見つめる'])
  })

  it('a refused push (the account is full) still pulls the other devices\' changes, then reports the error', async () => {
    const server = fakeTurso()
    const pc = await device(server)
    const deck = await createDeck(pc.db, { name: 'N2' })
    await addNote(pc.db, deck.id, { front: '眺める', back: 'ngắm nhìn' })
    await settle()
    await sync(pc)
    const phone = await device(server)
    await createDeck(phone.db, { name: 'Trên điện thoại' })
    await settle()
    const full: Remote = { ...phone.remote, push: () => Promise.reject(new Error('Tài khoản đã đầy dung lượng')) }
    await expect(phone.engine.sync(full)).rejects.toThrow('đầy dung lượng')
    expect(await fronts(phone)).toEqual(['眺める'])
    // The change made here stays to send.
    expect(await phone.engine.state.state.where('dirty').equals(1).count()).toBeGreaterThan(0)
  })

  it('a change made here while a pull is deciding is not overwritten by the pulled copy', async () => {
    const server = fakeTurso()
    const pc = await device(server)
    const deck = await createDeck(pc.db, { name: 'N2' })
    const note = await addNote(pc.db, deck.id, { front: '扱う', back: 'xử lý' })
    await settle()
    await sync(pc)
    const phone = await device(server)
    await sync(phone)
    time = 5_000
    await updateNote(pc.db, note.id, { back: 'đối xử (pc)' })
    await settle()
    await sync(pc)

    // The phone's pull reads what it knows, then the learner edits the same word before the pull writes.
    time = 6_000
    const states = phone.engine.state.state
    const bulkGet = states.bulkGet.bind(states)
    let edited = false
    states.bulkGet = (async (keys: string[]) => {
      const out = await bulkGet(keys)
      if (!edited) {
        edited = true
        await updateNote(phone.db, note.id, { back: 'đối xử (phone)' })
      }
      return out
    }) as unknown as typeof states.bulkGet
    await sync(phone)
    states.bulkGet = bulkGet
    expect((await phone.db.notes.get(note.id))?.back).toBe('đối xử (phone)')
    // The newer local edit goes up next and reaches the pc.
    await settle()
    await sync(phone)
    await sync(pc)
    expect((await pc.db.notes.get(note.id))?.back).toBe('đối xử (phone)')
  })

  it('on connecting, merges both devices: records only one side has go to the other', async () => {
    const server = fakeTurso()
    const pc = await device(server)
    await addNote(pc.db, (await createDeck(pc.db, { name: 'Máy tính' })).id, { front: '牛丼', back: 'cơm bò' })
    await settle()
    await sync(pc)
    const phone = await device(server)
    await addNote(phone.db, (await createDeck(phone.db, { name: 'Điện thoại' })).id, { front: '絵', back: 'tranh' })
    await phone.engine.reset()
    await sync(phone)
    await sync(pc)
    expect(await fronts(pc)).toEqual(['牛丼', '絵'].sort())
    expect(await fronts(phone)).toEqual(['牛丼', '絵'].sort())
  })

  it('a wipe or a restore on one device reaches the other', async () => {
    const server = fakeTurso()
    const pc = await device(server)
    const deck = await createDeck(pc.db, { name: 'N2' })
    await addNote(pc.db, deck.id, { front: '潰す', back: 'つぶす' })
    await settle()
    const backup = await exportBackup(pc.db)
    await addNote(pc.db, deck.id, { front: '粗末', back: 'そまつ' })
    await settle()
    await sync(pc)
    const phone = await device(server)
    await sync(phone)
    expect(await fronts(phone)).toEqual(['潰す', '粗末'])

    time = 5_000
    await restoreBackup(pc.db, backup)
    await settle()
    await sync(pc)
    await sync(phone)
    expect(await fronts(phone)).toEqual(['潰す'])

    time = 6_000
    await wipeAll(pc.db)
    await settle()
    await sync(pc)
    await sync(phone)
    expect(await phone.db.notes.count()).toBe(0)
    expect(await phone.db.decks.count()).toBe(0)
  })

  it('skips a pulled record that the app could not read', async () => {
    const server = fakeTurso()
    const pc = await device(server)
    await sync(pc)
    server.db
      .prepare("INSERT INTO kotoba_records VALUES ('notes', 'bad', '{\"id\":\"bad\",\"front\":1}', 9, 0, 1)")
      .all()
    const phone = await device(server)
    expect(await sync(phone)).toEqual({ pushed: 0, pulled: 0 })
    expect(await phone.db.notes.count()).toBe(0)
  })

  it('notes nothing while sync is off', async () => {
    const server = fakeTurso()
    const pc = await device(server)
    pc.engine.disable()
    await createDeck(pc.db, { name: 'N2' })
    await settle()
    expect(await pc.engine.state.state.count()).toBe(0)
  })

  it('pulls in pages', async () => {
    const server = fakeTurso()
    const pc = await device(server)
    const deck = await createDeck(pc.db, { name: 'N2' })
    await pc.db.notes.bulkAdd(
      Array.from({ length: 600 }, (_, i) => ({
        id: `n${i}`,
        deckId: deck.id,
        front: `語${i}`,
        back: 'nghĩa',
        tags: [],
        createdAt: i,
        updatedAt: i,
      })),
    )
    await settle()
    expect((await sync(pc)).pushed).toBe(601)
    const phone = await device(server)
    expect((await sync(phone)).pulled).toBe(601)
    expect(await phone.db.notes.count()).toBe(600)
  })
})

describe('SyncEngine with any server', () => {
  const deckRow = (i: number): RemoteRow => ({
    tbl: 'decks',
    id: `d${i}`,
    data: { id: `d${i}`, name: `Tập ${i}`, archived: false, createdAt: i },
    mod: 10 + i,
    deleted: false,
    seq: i,
  })

  it('keeps pulling after a short page, and stops at an empty one', async () => {
    const pages = [[deckRow(1), deckRow(2)], [deckRow(3)], [deckRow(4), deckRow(5)], []]
    const asked: number[] = []
    const remote: Remote = {
      init: async () => {},
      push: async () => {},
      pull: async (after) => {
        asked.push(after)
        return pages.shift() ?? []
      },
    }
    const engine = new SyncEngine(createDb(`t-${newId()}`), new SyncStateDb(`s-${newId()}`), () => time)
    expect(await engine.sync(remote)).toEqual({ pushed: 0, pulled: 5 })
    expect(asked).toEqual([0, 2, 3, 5])
    expect(await engine.db.decks.count()).toBe(5)
    expect((await engine.state.meta.get('cursor'))?.value).toBe(5)
  })

  it('stops when the server does not move forward', async () => {
    let calls = 0
    const remote: Remote = {
      init: async () => {},
      push: async () => {},
      pull: async () => {
        calls++
        return [deckRow(1)]
      },
    }
    const engine = new SyncEngine(createDb(`t-${newId()}`), new SyncStateDb(`s-${newId()}`), () => time)
    await engine.sync(remote)
    expect(calls).toBe(2)
  })

  it('a row the server skipped as too large is not sent again until it changes', async () => {
    const sent: string[][] = []
    let skip = true
    const remote: Remote = {
      init: async () => {},
      push: async (rows: PushRow[]) => {
        sent.push(rows.map((r) => r.id))
        return { skipped: skip ? rows.filter((r) => r.tbl === 'decks').map(({ tbl, id }) => ({ tbl, id })) : [] }
      },
      pull: async () => [],
    }
    const db = createDb(`t-${newId()}`)
    const engine = new SyncEngine(db, new SyncStateDb(`s-${newId()}`), () => time)
    engine.enable()
    const deck = await createDeck(db, { name: 'N2' })
    await addNote(db, deck.id, { front: '潰す', back: 'つぶす' })
    await settle()
    expect(await engine.sync(remote)).toEqual({ pushed: 2, pulled: 0, tooLarge: 1 })
    expect(await engine.tooLargeCount()).toBe(1)
    expect(await engine.sync(remote)).toEqual({ pushed: 0, pulled: 0 })
    expect(sent).toHaveLength(1)

    skip = false
    time += 1000
    await db.decks.update(deck.id, { name: 'N2 mới' })
    await settle()
    expect(await engine.sync(remote)).toEqual({ pushed: 1, pulled: 0 })
    expect(sent[1]).toEqual([deck.id])
    expect(await engine.tooLargeCount()).toBe(0)
  })
})

describe('SyncEngine: the learner’s settings and other own values (prefs)', () => {
  it('carries settings and the Tra từ history to the other device, not device-only values', async () => {
    const server = fakeTurso()
    const pc = await device(server)
    const phone = await device(server)
    time = 10_000
    await saveSettings(pc.db, { newPerDay: 7, reminderTime: '21:30' })
    await setMeta(pc.db, 'lookupHistory', ['勉強', '学生'])
    await setMeta(pc.db, 'lastBackupAt', 123)
    await settle()
    await sync(pc)
    await sync(phone)
    expect(await getSettings(phone.db)).toMatchObject({ newPerDay: 7, reminderTime: '21:30' })
    expect(await getMeta(phone.db, 'lookupHistory')).toEqual(['勉強', '学生'])
    expect(await getMeta(phone.db, 'lastBackupAt')).toBeUndefined()

    // The later change wins, both ways.
    time = 11_000
    await saveSettings(phone.db, { newPerDay: 12 })
    await settle()
    await sync(phone)
    await sync(pc)
    expect((await getSettings(pc.db)).newPerDay).toBe(12)
  })

  it('sends settings kept before the sync was set up; a copy already on the server wins over them', async () => {
    const server = fakeTurso()
    const first = await device(server)
    time = 20_000
    await saveSettings(first.db, { newPerDay: 15 })
    await settle()
    await sync(first)

    // A device with its own old settings, connected after.
    const db = createDb(`t-${newId()}`)
    await saveSettings(db, { newPerDay: 3, theme: 'dark' })
    const engine = new SyncEngine(db, new SyncStateDb(`s-${newId()}`), () => time)
    engine.enable()
    await engine.reset()
    const second = { db, engine, remote: tursoRemote(CFG, server.fetch) }
    await sync(second)
    expect((await getSettings(second.db)).newPerDay).toBe(15)

    // A device whose settings the server does not have yet sends them.
    const server2 = fakeTurso()
    const lone = createDb(`t-${newId()}`)
    await saveSettings(lone, { newPerDay: 4 })
    const e2 = new SyncEngine(lone, new SyncStateDb(`s-${newId()}`), () => time)
    e2.enable()
    await e2.reset()
    await e2.sync(tursoRemote(CFG, server2.fetch))
    const other = await device(server2)
    await sync(other)
    expect((await getSettings(other.db)).newPerDay).toBe(4)
  })
})
