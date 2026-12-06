import { authenticate } from "./cli-token"
import { getDb, type Db } from "./db/client"

/** 200 KB: the largest POST body (cargo output) a CLI attempt accepts. */
export const MAX_BODY_BYTES = 204_800

/** CLI responses are never cached. */
export const NO_STORE = { "cache-control": "no-store" } as const

export const cliJson = (body: unknown, status = 200) => Response.json(body, { status, headers: NO_STORE })

export const cliError = (status: number, message: string) => cliJson({ error: message }, status)

/** The database and the bearer token's user, or a 401 response. Never reads the session cookie. */
export async function cliAuth(req: Request): Promise<{ db: Db; userId: string } | Response> {
  const db = await getDb()
  const auth = await authenticate(req, db)
  if (!auth) return cliError(401, "A valid CLI token is required: send Authorization: Bearer <token>.")
  return { db, userId: auth.userId }
}
