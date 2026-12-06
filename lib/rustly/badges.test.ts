import { describe, expect, it } from "vitest"
import { badges } from "./badges"
import { createTestDb } from "./db/client"
import { attempt, user, xpEvent } from "./db/schema"

const NOW = new Date("2026-12-06T12:00:00Z")
const DAY = 86_400_000

async function setup() {
  const db = await createTestDb()
  await db.insert(user).values([
    { id: "u1", name: "U", email: "u@example.com" },
    { id: "u2", name: "V", email: "v@example.com" },
  ])
  return db
}

const byId = (list: Awaited<ReturnType<typeof badges>>, id: string) => list.find((b) => b.id === id)!

describe("badges", () => {
  it("returns all four in a fixed order, none earned for a new learner", async () => {
    const db = await setup()
    const list = await badges(db, "u1", NOW)
    expect(list.map((b) => b.id)).toEqual(["first-compile", "zero-clones", "clippy-clean", "seven-day-streak"])
    expect(list.map((b) => b.name)).toEqual(["First compile", "Zero clones", "Clippy clean", "7-day streak"])
    expect(list.every((b) => b.earnedAt === null)).toBe(true)
  })

  it("first compile: the earliest attempt that is not a compile_error", async () => {
    const db = await setup()
    await db.insert(attempt).values([
      { id: "a1", userId: "u1", status: "compile_error", createdAt: new Date("2026-12-01T10:00:00Z") },
      { id: "a2", userId: "u2", status: "pass", createdAt: new Date("2026-12-01T09:00:00Z") },
    ])
    expect(byId(await badges(db, "u1", NOW), "first-compile").earnedAt).toBeNull()
    await db.insert(attempt).values([
      { id: "a3", userId: "u1", status: "fail", createdAt: new Date("2026-12-03T10:00:00Z") },
      { id: "a4", userId: "u1", status: "pass", createdAt: new Date("2026-12-04T10:00:00Z") },
    ])
    expect(byId(await badges(db, "u1", NOW), "first-compile").earnedAt).toEqual(new Date("2026-12-03T10:00:00Z"))
  })

  it("clippy clean: a pass whose raw mentions clippy and has no warning: lines", async () => {
    const db = await setup()
    await db.insert(attempt).values([
      {
        id: "a1",
        userId: "u1",
        status: "pass",
        raw: "$ cargo clippy\n    Checking x\n  warning: unused variable\n",
        createdAt: new Date("2026-12-01T10:00:00Z"),
      },
      { id: "a2", userId: "u1", status: "pass", raw: "test result: ok", createdAt: new Date("2026-12-02T10:00:00Z") },
      { id: "a3", userId: "u1", status: "fail", raw: "cargo clippy\nFinished", createdAt: new Date("2026-12-03T10:00:00Z") },
    ])
    expect(byId(await badges(db, "u1", NOW), "clippy-clean").earnedAt).toBeNull()
    await db.insert(attempt).values({
      id: "a4",
      userId: "u1",
      status: "pass",
      raw: "$ cargo clippy\n    Checking x\n    Finished dev\ntest result: ok",
      createdAt: new Date("2026-12-04T10:00:00Z"),
    })
    expect(byId(await badges(db, "u1", NOW), "clippy-clean").earnedAt).toEqual(new Date("2026-12-04T10:00:00Z"))
  })

  it("clippy clean: only a line starting with warning: (after trimming) counts, case-insensitive on clippy", async () => {
    const db = await setup()
    await db.insert(attempt).values({
      id: "a1",
      userId: "u1",
      status: "pass",
      raw: "Running CLIPPY\nnote: this mentions warning: mid-line\n",
      createdAt: new Date("2026-12-04T10:00:00Z"),
    })
    expect(byId(await badges(db, "u1", NOW), "clippy-clean").earnedAt).toEqual(new Date("2026-12-04T10:00:00Z"))
    await db.insert(attempt).values({
      id: "a2",
      userId: "u2",
      status: "pass",
      raw: "clippy\n   warning: unused\n",
      createdAt: new Date("2026-12-04T10:00:00Z"),
    })
    expect(byId(await badges(db, "u2", NOW), "clippy-clean").earnedAt).toBeNull()
  })

  it("zero clones is not earned until code review exists", async () => {
    const db = await setup()
    expect(byId(await badges(db, "u1", NOW), "zero-clones").earnedAt).toBeNull()
  })

  it("7-day streak: seven consecutive pass days, earned on the seventh day at UTC midnight", async () => {
    const db = await setup()
    const day = (n: number) => new Date(Date.UTC(2026, 11, 1) + n * DAY + 5 * 3_600_000)
    await db.insert(xpEvent).values(
      Array.from({ length: 6 }, (_, i) => ({ id: `x${i}`, userId: "u1", amount: 20, reason: "exercise", ref: `exercise:e${i}`, createdAt: day(i) })),
    )
    expect(byId(await badges(db, "u1", NOW), "seven-day-streak").earnedAt).toBeNull()
    await db.insert(xpEvent).values({ id: "x6", userId: "u1", amount: 20, reason: "exercise", ref: "exercise:e6", createdAt: day(6) })
    expect(byId(await badges(db, "u1", NOW), "seven-day-streak").earnedAt).toEqual(new Date("2026-12-07T00:00:00Z"))
  })
})
