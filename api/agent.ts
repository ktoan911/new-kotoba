import { handleAgent } from './_lib/agent.js'
import { route } from './_lib/live.js'

/** POST /api/agent (Vercel Function): the app hub reads the account and adds words (docs/agent-api.md). */
const handle = route(handleAgent)

export const POST = handle
export const GET = handle
export const PUT = handle
export const PATCH = handle
export const DELETE = handle
