import type { Deps } from './http.js'

/** One `fetch` for the whole process, so the database's tables are made once per cold start (db.ts). */
const liveFetch: typeof fetch = (...args) => fetch(...args)

/** What a deployed function runs with: its environment variables and the real network. */
export function live(): Deps {
  return { env: process.env, fetch: liveFetch }
}

/**
 * A route's exports: every method goes to the handler, which answers anything but POST with 405 in the
 * API's own error shape.
 */
export function route(handler: (request: Request, deps: Deps) => Promise<Response>) {
  return (request: Request) => handler(request, live())
}
