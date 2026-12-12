import type { DatabaseSync as Db } from 'node:sqlite'

// Loaded at run time: Vite will not bundle a Node built-in into a jsdom test.
const { DatabaseSync } = (
  globalThis as unknown as { process: { getBuiltinModule(id: string): { DatabaseSync: typeof Db } } }
).process.getBuiltinModule('node:sqlite')

type Value = { type: string; value?: string | number }

function toValue(v: unknown): Value {
  if (v === null || v === undefined) return { type: 'null' }
  if (typeof v === 'bigint') return { type: 'integer', value: String(v) }
  if (typeof v === 'number') return Number.isInteger(v) ? { type: 'integer', value: String(v) } : { type: 'float', value: v }
  return { type: 'text', value: String(v) }
}

function fromValue(v: Value): string | number | null {
  if (v.type === 'null') return null
  if (v.type === 'integer') return Number(v.value)
  return v.value as string | number
}

/**
 * A Turso database for tests: the `/v2/pipeline` HTTP API answered by a real SQLite (Node's `node:sqlite`),
 * so the SQL the app sends runs for real. `fetch` is what the app calls; `requests` counts the calls.
 */
export function fakeTurso(token = 'secret') {
  const db = new DatabaseSync(':memory:')
  let online = true
  const server = {
    db,
    requests: 0,
    setOnline(on: boolean) {
      online = on
    },
    fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
      server.requests++
      if (!online) throw new TypeError('Failed to fetch')
      const url = String(input)
      if (!/^https:\/\/[^/]+\.turso\.io\/v2\/pipeline$/.test(url)) return new Response('not found', { status: 404 })
      if ((init?.headers as Record<string, string>)?.Authorization !== `Bearer ${token}`) {
        return new Response('unauthorized', { status: 401 })
      }
      const body = JSON.parse(String(init?.body)) as {
        requests: { type: string; stmt?: { sql: string; args: Value[] } }[]
      }
      const results = body.requests.map((r) => {
        if (r.type === 'close') return { type: 'ok', response: { type: 'close' } }
        try {
          const rows = db.prepare(r.stmt!.sql).all(...r.stmt!.args.map(fromValue))
          return {
            type: 'ok',
            response: { type: 'execute', result: { rows: rows.map((row) => Object.values(row).map(toValue)) } },
          }
        } catch (e) {
          return { type: 'error', error: { message: (e as Error).message } }
        }
      })
      return new Response(JSON.stringify({ baton: null, results }), { status: 200 })
    }) as typeof fetch,
  }
  return server
}
