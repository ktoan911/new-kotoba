import { handleAgentKey } from './_lib/agentKey.js'
import { route } from './_lib/live.js'

/** POST /api/agent-key (Vercel Function): the account's key for the app hub. */
const handle = route(handleAgentKey)

export const POST = handle
export const GET = handle
export const PUT = handle
export const PATCH = handle
export const DELETE = handle
