// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { clientIp, countBack, countUnder, ipBucket } from './limits.js'
import { fakeTurso } from '../../src/test/fakeTurso.js'

describe('ipBucket', () => {
  it.each([
    ['1.2.3.4', '1.2.3.4'],
    ['2001:db8:1:2::a', '2001:db8:1:2::/64'],
    ['2001:0DB8:0001:0002:ffff:ffff:ffff:ffff', '2001:db8:1:2::/64'],
    ['2001:db8::1', '2001:db8:0:0::/64'],
    ['[2001:db8:1:2::1]', '2001:db8:1:2::/64'],
    ['fe80::1%eth0', 'fe80:0:0:0::/64'],
    ['::1', '0:0:0:0::/64'],
    ['::', '0:0:0:0::/64'],
    ['::ffff:1.2.3.4', '1.2.3.4'],
    ['::ffff:102:304', '1.2.3.4'],
    ['64:ff9b::1.2.3.4', '64:ff9b:0:0::/64'],
    ['1:2:3:4:5:6:7:8', '1:2:3:4::/64'],
  ])('%s → %s', (ip, bucket) => {
    expect(ipBucket(ip)).toBe(bucket)
  })

  it.each(['unknown', '1:2:3:4:5:6:7:8:9', '1::2::3', '12345::1', 'g::1', '::ffff:1.2.3.400'])(
    'keeps %s as it came (lower case), not being an address it knows',
    (ip) => {
      expect(ipBucket(ip)).toBe(ip.toLowerCase())
    },
  )

  it('reads the first x-forwarded-for entry', () => {
    const req = (h?: string) => new Request('https://kotoba.test/', { headers: h ? { 'x-forwarded-for': h } : {} })
    expect(clientIp(req('2001:db8::1, 10.0.0.1'))).toBe('2001:db8::1')
    expect(clientIp(req())).toBe('unknown')
  })
})

describe('countUnder', () => {
  const run = (t: ReturnType<typeof fakeTurso>, s: { sql: string; args?: unknown[] }) =>
    t.db.prepare(s.sql).all(...((s.args ?? []) as (string | number)[]))

  it('counts up to the limit and no further, and countBack gives one back', () => {
    const t = fakeTurso()
    t.db.prepare('CREATE TABLE c (k TEXT, p TEXT, n INTEGER, PRIMARY KEY (k, p))').all()
    const hit = () => run(t, countUnder('c', 'k', 'p', 'a', 'day', 2))
    expect(hit()).toEqual([{ n: 1 }])
    expect(hit()).toEqual([{ n: 2 }])
    expect(hit()).toEqual([])
    expect(t.db.prepare('SELECT n FROM c').all()).toEqual([{ n: 2 }])
    run(t, countBack('c', 'k', 'p', 'a', 'day'))
    expect(hit()).toEqual([{ n: 2 }])
    // a limit of 0 counts nothing, not even a first row
    expect(run(t, countUnder('c', 'k', 'p', 'b', 'day', 0))).toEqual([])
    expect(t.db.prepare("SELECT COUNT(*) AS n FROM c WHERE k = 'b'").all()).toEqual([{ n: 0 }])
  })
})
