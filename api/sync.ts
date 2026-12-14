import { route } from './_lib/live.js'
import { handleSync } from './_lib/sync.js'

/** POST /api/sync (Vercel Function): the signed-in account's records. */
const handle = route(handleSync)

export const POST = handle
export const GET = handle
export const PUT = handle
export const PATCH = handle
export const DELETE = handle
