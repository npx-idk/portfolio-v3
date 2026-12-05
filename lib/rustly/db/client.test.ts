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
