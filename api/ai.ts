import { handleAi } from './_lib/ai.js'
import { route } from './_lib/live.js'

/** POST /api/ai (Vercel Function): a DeepInfra chat completion with the app's key, for signed-in accounts. */
const handle = route(handleAi)

export const POST = handle
export const GET = handle
export const PUT = handle
export const PATCH = handle
export const DELETE = handle
