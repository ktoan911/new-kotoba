import { handleAccount } from './_lib/account.js'
import { route } from './_lib/live.js'

/** POST /api/account (Vercel Function): sign in with a password, or create its account. */
const handle = route(handleAccount)

export const POST = handle
export const GET = handle
export const PUT = handle
export const PATCH = handle
export const DELETE = handle
