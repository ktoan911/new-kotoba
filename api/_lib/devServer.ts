import type { IncomingMessage, ServerResponse } from 'node:http'
import { loadEnv, type Plugin } from 'vite'

/**
 * `npm run dev` only: serves /api/account, /api/sync and /api/ai with the Vercel Functions themselves
 * (api/*.ts, loaded through Vite so edits apply without a restart). Their environment comes from
 * `.env.local` (never committed); variables already set in the shell win. `vite build` and `vite preview`
 * do not use it (preview and e2e have no /api).
 */

const ROUTES = new Set(['account', 'sync', 'ai', 'push'])

async function toRequest(req: IncomingMessage): Promise<Request> {
  const method = req.method ?? 'GET'
  const headers = new Headers()
  for (const [k, v] of Object.entries(req.headers)) {
    if (v !== undefined) headers.set(k, Array.isArray(v) ? v.join(', ') : v)
  }
  // Vercel sets the client's address; here it is the socket's (for the sign-in rate limit).
  if (!headers.has('x-forwarded-for') && req.socket.remoteAddress) headers.set('x-forwarded-for', req.socket.remoteAddress)
  let body: Uint8Array<ArrayBuffer> | undefined
  if (method !== 'GET' && method !== 'HEAD') {
    const chunks: Uint8Array[] = []
    for await (const chunk of req) chunks.push(chunk as Uint8Array)
    body = new Uint8Array(chunks.reduce((n, c) => n + c.byteLength, 0))
    let at = 0
    for (const c of chunks) {
      body.set(c, at)
      at += c.byteLength
    }
  }
  return new Request(`http://${req.headers.host ?? 'localhost'}${req.url ?? '/'}`, { method, headers, body })
}

async function send(res: ServerResponse, response: Response): Promise<void> {
  res.statusCode = response.status
  response.headers.forEach((v, k) => res.setHeader(k, v))
  res.end(new Uint8Array(await response.arrayBuffer()))
}

const notFound = () =>
  new Response(JSON.stringify({ error: { code: 'bad_request', message: 'No such API.' } }), {
    status: 404,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  })

export function apiDevServer(): Plugin {
  return {
    name: 'kotoba-api-dev',
    apply: 'serve',
    configureServer(server) {
      const env = loadEnv(server.config.mode, server.config.envDir, '')
      for (const [k, v] of Object.entries(env)) {
        if (process.env[k] === undefined) process.env[k] = v
      }
      server.middlewares.use((req, res, next) => {
        const name = /^\/api\/([^/?#]*)(?:[?#]|$)/.exec(req.url ?? '')?.[1]
        if (name === undefined) return next()
        void (async () => {
          if (!ROUTES.has(name)) return send(res, notFound())
          const mod = (await server.ssrLoadModule(`/api/${name}.ts`)) as Record<string, unknown>
          const handler = mod[req.method ?? 'GET'] ?? mod.POST
          if (typeof handler !== 'function') return send(res, notFound())
          await send(res, await (handler as (r: Request) => Promise<Response>)(await toRequest(req)))
        })().catch(next)
      })
    },
  }
}
