import { createHash } from "node:crypto"
import { eq } from "drizzle-orm"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { authenticate, createToken, listTokens, MAX_ACTIVE_TOKENS, revokeToken } from "./cli-token"
import { createTestDb, type Db } from "./db/client"
import { cliToken, user } from "./db/schema"

let db: Db

beforeEach(async () => {
  vi.stubEnv("RUSTLY_ALLOWED_EMAILS", "u1@example.com,u2@example.com")
  db = await createTestDb()
  await db.insert(user).values([
    { id: "u1", name: "U", email: "u1@example.com" },
    { id: "u2", name: "V", email: "u2@example.com" },
  ])
})

const bearer = (token: string, extra: Record<string, string> = {}) =>
  new Request("http://localhost/api/rustly/cli/status", { headers: { authorization: `Bearer ${token}`, ...extra } })

describe("cli tokens", () => {
  it("round-trips: create, authenticate, revoke, then authentication fails", async () => {
    const { id, token } = await createToken(db, "u1", "laptop")
    expect(token).toMatch(/^rly_[A-Za-z0-9_-]{43}$/)
    expect(await authenticate(bearer(token), db)).toEqual({ userId: "u1" })
    await revokeToken(db, "u1", id)
    expect(await authenticate(bearer(token), db)).toBeNull()
  })

  it("authenticate returns null once the token's user is off the allow-list", async () => {
    const { token } = await createToken(db, "u1", "laptop")
    vi.stubEnv("RUSTLY_ALLOWED_EMAILS", "u2@example.com")
    expect(await authenticate(bearer(token), db)).toBeNull()
    vi.stubEnv("RUSTLY_ALLOWED_EMAILS", "")
    expect(await authenticate(bearer(token), db)).toBeNull()
    vi.stubEnv("RUSTLY_ALLOWED_EMAILS", " U1@Example.com ")
    expect(await authenticate(bearer(token), db)).toEqual({ userId: "u1" })
  })

  it("stores only the sha256 hash, never the token", async () => {
    const { id, token } = await createToken(db, "u1", "laptop")
    const [row] = await db.select().from(cliToken).where(eq(cliToken.id, id))
    expect(row.tokenHash).not.toBe(token)
    expect(row.tokenHash).toBe(createHash("sha256").update(token).digest("hex"))
    expect(JSON.stringify(row)).not.toContain(token)
  })

  it("refuses a 6th active token, and allows one again after a revoke", async () => {
    const ids: string[] = []
    for (let i = 0; i < MAX_ACTIVE_TOKENS; i++) ids.push((await createToken(db, "u1", `t${i}`)).id)
    await expect(createToken(db, "u1", "sixth")).rejects.toThrow(/5 active tokens/)
    // Another user's limit is separate.
    await expect(createToken(db, "u2", "other")).resolves.toBeTruthy()
    await revokeToken(db, "u1", ids[0])
    await expect(createToken(db, "u1", "sixth")).resolves.toBeTruthy()
  })

  it("rejects an empty or over-40-character name", async () => {
    await expect(createToken(db, "u1", "   ")).rejects.toThrow(/name/i)
    await expect(createToken(db, "u1", "x".repeat(41))).rejects.toThrow(/40/)
    await expect(createToken(db, "u1", "x".repeat(40))).resolves.toBeTruthy()
  })

  it("listTokens never returns the token or its hash, and is scoped to the user", async () => {
    const { token } = await createToken(db, "u1", "laptop")
    await createToken(db, "u2", "theirs")
    const list = await listTokens(db, "u1")
    expect(list).toHaveLength(1)
    expect(Object.keys(list[0]).sort()).toEqual(["createdAt", "id", "lastUsedAt", "name", "revoked"])
    const text = JSON.stringify(list)
    expect(text).not.toContain(token)
    expect(text).not.toContain(createHash("sha256").update(token).digest("hex"))
    expect(list[0]).toMatchObject({ name: "laptop", revoked: false, lastUsedAt: null })
  })

  it("updates last_used_at on authenticate", async () => {
    const { token } = await createToken(db, "u1", "laptop")
    await authenticate(bearer(token), db)
    const [t] = await listTokens(db, "u1")
    expect(t.lastUsedAt).toBeInstanceOf(Date)
  })

  it("revoking another user's token does nothing", async () => {
    const { id, token } = await createToken(db, "u1", "laptop")
    await revokeToken(db, "u2", id)
    expect(await authenticate(bearer(token), db)).toEqual({ userId: "u1" })
  })

  it("ignores cookies, other schemes, malformed and unknown tokens", async () => {
    const { token } = await createToken(db, "u1", "laptop")
    const cookieOnly = new Request("http://localhost/x", { headers: { cookie: `better-auth.session_token=${token}` } })
    expect(await authenticate(cookieOnly, db)).toBeNull()
    const basic = new Request("http://localhost/x", { headers: { authorization: `Basic ${token}` } })
    expect(await authenticate(basic, db)).toBeNull()
    expect(await authenticate(bearer("rly_nope"), db)).toBeNull()
    expect(await authenticate(bearer("not-a-token"), db)).toBeNull()
    expect(await authenticate(bearer(""), db)).toBeNull()
  })
})
