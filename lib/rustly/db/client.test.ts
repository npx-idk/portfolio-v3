import { describe, expect, it } from "vitest"
import { createTestDb } from "./client"
import { chatThread, planVersion, user } from "./schema"
import { eq } from "drizzle-orm"

async function seedUser(db: Awaited<ReturnType<typeof createTestDb>>) {
  await db.insert(user).values({
    id: "u1",
    name: "Test",
    email: "t@example.com",
  })
}

describe("rustly db", () => {
  it("stores and reads back a plan_version", async () => {
    const db = await createTestDb()
    await seedUser(db)
    await db.insert(planVersion).values({
      id: "p1",
      userId: "u1",
      version: 1,
      plan: { modules: [] },
      reason: "first plan",
    })
    const rows = await db.select().from(planVersion).where(eq(planVersion.userId, "u1"))
    expect(rows).toHaveLength(1)
    expect(rows[0].plan).toEqual({ modules: [] })
    expect(rows[0].createdAt).toBeInstanceOf(Date)
  })

  it("rejects a second chat_thread for the same user and module", async () => {
    const db = await createTestDb()
    await seedUser(db)
    await db.insert(chatThread).values({ id: "t1", userId: "u1", moduleId: "m1" })
    await expect(
      db.insert(chatThread).values({ id: "t2", userId: "u1", moduleId: "m1" }),
    ).rejects.toThrow()
  })

  it("gives each test db its own state", async () => {
    const a = await createTestDb()
    const b = await createTestDb()
    await seedUser(a)
    expect(await b.select().from(user)).toHaveLength(0)
  })
})

describe("getDb", () => {
  it("on Vercel without DATABASE_URL: throws a clear error and doesn't cache it", async () => {
    const { getDb, MISSING_DATABASE_URL } = await import("./client")
    const env = { VERCEL: process.env.VERCEL, DATABASE_URL: process.env.DATABASE_URL }
    const shared = globalThis as typeof globalThis & { __rustlyDb?: unknown }
    const before = shared.__rustlyDb
    shared.__rustlyDb = undefined
    try {
      process.env.VERCEL = "1"
      delete process.env.DATABASE_URL
      await expect(getDb()).rejects.toThrow(MISSING_DATABASE_URL)
      expect(shared.__rustlyDb).toBeUndefined()

      // A later call with the URL set opens Neon instead of replaying the failure.
      process.env.DATABASE_URL = "postgres://u:p@example.invalid/db"
      await expect(getDb()).resolves.toBeDefined()
    } finally {
      shared.__rustlyDb = before
      for (const [k, v] of Object.entries(env)) {
        if (v === undefined) delete process.env[k]
        else process.env[k] = v
      }
    }
  })
})
