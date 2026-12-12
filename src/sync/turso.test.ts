import { describe, expect, it } from 'vitest'
import { fakeTurso } from '../test/fakeTurso'
import { httpUrl, pipeline } from './turso'

const CFG = { url: 'libsql://kotoba-me.aws-ap-northeast-1.turso.io', token: 'secret' }

describe('httpUrl', () => {
  it('turns the libsql URL Turso prints into its https address', () => {
    expect(httpUrl(' libsql://kotoba-me.aws-ap-northeast-1.turso.io/ ')).toBe('https://kotoba-me.aws-ap-northeast-1.turso.io')
    expect(httpUrl('https://kotoba-me.turso.io')).toBe('https://kotoba-me.turso.io')
    expect(httpUrl('kotoba-me.turso.io')).toBe('https://kotoba-me.turso.io')
  })

  it('refuses anything that is not a Turso database', () => {
    for (const bad of ['', 'http://kotoba-me.turso.io', 'https://evil.example.com', 'libsql://turso.io.evil.com']) {
      expect(() => httpUrl(bad)).toThrow('URL không hợp lệ')
    }
  })
})

describe('pipeline', () => {
  it('runs statements with their arguments and returns the rows', async () => {
    const server = fakeTurso()
    const [, rows] = await pipeline(
      CFG,
      [{ sql: 'CREATE TABLE t (a TEXT, b INTEGER, c REAL)' }, { sql: 'SELECT ? AS a, ? AS b, ? AS c, NULL AS d', args: ['語', 3, 1.5] }],
      server.fetch,
    )
    expect(rows).toEqual([['語', 3, 1.5, null]])
  })

  it('explains a wrong token, an unknown database, a lost network and an SQL error', async () => {
    const server = fakeTurso()
    await expect(pipeline({ ...CFG, token: 'nope' }, [{ sql: 'SELECT 1' }], server.fetch)).rejects.toThrow('Token không đúng')
    const missing = (async () => new Response('', { status: 404 })) as typeof fetch
    await expect(pipeline(CFG, [{ sql: 'SELECT 1' }], missing)).rejects.toThrow('Không tìm thấy cơ sở dữ liệu')
    server.setOnline(false)
    await expect(pipeline(CFG, [{ sql: 'SELECT 1' }], server.fetch)).rejects.toThrow('Không kết nối được Turso')
    server.setOnline(true)
    await expect(pipeline(CFG, [{ sql: 'SELEC 1' }], server.fetch)).rejects.toThrow('Turso báo lỗi')
  })
})
