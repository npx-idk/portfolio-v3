import { createHash, randomBytes, randomUUID } from "node:crypto"
import { and, count, desc, eq, isNull } from "drizzle-orm"
import type { Db } from "./db/client"
import { isAllowed } from "./allowlist"
import { cliToken, user } from "./db/schema"
import { UserFacingError } from "./user-error"

export const MAX_ACTIVE_TOKENS = 5
export const TOKEN_NAME_MAX = 40
const PREFIX = "rly_"

export type CliTokenInfo = { id: string; name: string; createdAt: Date; lastUsedAt: Date | null; revoked: boolean }

const hash = (token: string) => createHash("sha256").update(token).digest("hex")

/**
 * Creates a token for the user and returns it: the only time it is ever
 * available. Only its SHA-256 hash is stored. Refuses a name outside 1-40
 * characters, or a 6th active token. (Count then insert, no transaction: two
 * racing creates could reach 6, which is harmless.)
 */
export async function createToken(db: Db, userId: string, name: string): Promise<{ id: string; token: string }> {
  const trimmed = name.trim()
  if (!trimmed) throw new UserFacingError("Give the token a name.")
  if (trimmed.length > TOKEN_NAME_MAX) throw new UserFacingError(`The name is longer than ${TOKEN_NAME_MAX} characters.`)
  const [{ active }] = await db
    .select({ active: count() })
    .from(cliToken)
    .where(and(eq(cliToken.userId, userId), isNull(cliToken.revokedAt)))
  if (active >= MAX_ACTIVE_TOKENS) {
    throw new UserFacingError(`You already have ${MAX_ACTIVE_TOKENS} active tokens. Revoke one first.`)
  }
  const id = randomUUID()
  const token = PREFIX + randomBytes(32).toString("base64url")
  await db.insert(cliToken).values({ id, userId, name: trimmed, tokenHash: hash(token) })
  return { id, token }
}

/** The user's tokens, newest first. Never the token or its hash. */
export async function listTokens(db: Db, userId: string): Promise<CliTokenInfo[]> {
  const rows = await db
    .select({
      id: cliToken.id,
      name: cliToken.name,
      createdAt: cliToken.createdAt,
      lastUsedAt: cliToken.lastUsedAt,
      revokedAt: cliToken.revokedAt,
    })
    .from(cliToken)
    .where(eq(cliToken.userId, userId))
    .orderBy(desc(cliToken.createdAt))
  return rows.map(({ revokedAt, ...r }) => ({ ...r, revoked: revokedAt !== null }))
}

/** Revokes one of the user's tokens; another user's id (or a revoked one) is a no-op. */
export async function revokeToken(db: Db, userId: string, id: string): Promise<void> {
  await db
    .update(cliToken)
    .set({ revokedAt: new Date() })
    .where(and(eq(cliToken.id, id), eq(cliToken.userId, userId), isNull(cliToken.revokedAt)))
}

/**
 * The user behind `Authorization: Bearer rly_…`, or null. Reads only that
 * header, never cookies. Looked up by hash, so no secret is compared in
 * memory. The token's user must still be on the allow-list (isAllowed). last_used_at is updated best-effort: a failure is logged, not fatal.
 */
export async function authenticate(req: Request, db: Db): Promise<{ userId: string } | null> {
  const match = /^Bearer\s+(\S+)\s*$/i.exec(req.headers.get("authorization") ?? "")
  const token = match?.[1]
  if (!token || !token.startsWith(PREFIX)) return null
  const [row] = await db
    .select({ id: cliToken.id, userId: cliToken.userId, email: user.email })
    .from(cliToken)
    .innerJoin(user, eq(user.id, cliToken.userId))
    .where(and(eq(cliToken.tokenHash, hash(token)), isNull(cliToken.revokedAt)))
  // A token outlives an invite only until the allow-list drops its user.
  if (!row || !isAllowed(row.email)) return null
  try {
    await db.update(cliToken).set({ lastUsedAt: new Date() }).where(eq(cliToken.id, row.id))
  } catch (e) {
    console.error("rustly: couldn't update cli_token.last_used_at", e)
  }
  return { userId: row.userId }
}
