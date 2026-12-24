import { handlePush } from './_lib/push.js'
import { route } from './_lib/live.js'

/** POST /api/push (Vercel Function): push subscriptions, and the scheduled tick that sends reminders. */
const handle = route(handlePush)

export const POST = handle
export const GET = handle
export const PUT = handle
export const PATCH = handle
export const DELETE = handle
