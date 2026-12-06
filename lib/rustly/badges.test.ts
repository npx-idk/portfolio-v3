import { describe, expect, it, vi } from "vitest"
import { badges } from "./badges"
import { createTestDb } from "./db/client"
import { attempt, codeReview, exercise, user, xpEvent } from "./db/schema"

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

  it("clippy clean is found in SQL with limit 1: raw attempts are never all loaded (fix 8)", async () => {
    const db = await setup()
    await db.insert(attempt).values(
      Array.from({ length: 20 }, (_, i) => ({
        id: `p${i}`,
        userId: "u1",
        status: "pass" as const,
        raw: i === 15 ? "$ cargo clippy\n    Finished dev\n" : `test result: ok ${i}\n   warning: unused\n`,
        createdAt: new Date(Date.UTC(2026, 11, 1, i)),
      })),
    )
    const client = (db as unknown as { $client: { query: (...a: unknown[]) => Promise<{ rows: unknown[] }> } }).$client
    const spy = vi.spyOn(client, "query")
    expect(byId(await badges(db, "u1", NOW), "clippy-clean").earnedAt).toEqual(new Date(Date.UTC(2026, 11, 1, 15)))
    const rawQueries = spy.mock.calls.map((c) => String(c[0])).filter((q) => /"raw"/.test(q))
    expect(rawQueries.length).toBeGreaterThan(0)
    expect(rawQueries.every((q) => /limit/i.test(q))).toBe(true)
    // At most one attempt's row came back from those queries.
    const rows = await Promise.all(
      spy.mock.calls.map((c, i) => (/"raw"/.test(String(c[0])) ? spy.mock.results[i].value : { rows: [] })),
    )
    expect(rows.reduce((n, r) => n + (r as { rows: unknown[] }).rows.length, 0)).toBeLessThanOrEqual(1)
    spy.mockRestore()
  })

  it("the Clippy clean hint says to include the cargo clippy command line in the paste (fix 8)", async () => {
    const list = await badges(await setup(), "u1", NOW)
    expect(byId(list, "clippy-clean").hint).toMatch(/`?cargo clippy`? command line/)
    expect(list.every((b) => typeof b.hint === "string" && b.hint.length > 0)).toBe(true)
  })

  it("zero clones is not earned until code review exists", async () => {
    const db = await setup()
    expect(byId(await badges(db, "u1", NOW), "zero-clones").earnedAt).toBeNull()
  })

  describe("zero clones", () => {
    const ex = (id: string, userId: string, moduleId: string, kind: "fix" | "boss" = "fix") => ({
      id,
      userId,
      moduleId,
      slug: id,
      title: id,
      kind,
      number: 1,
      files: {},
      solution: "s",
      hints: [],
      verification: "verified" as const,
    })
    const review = (id: string, userId: string, exerciseId: string | null, clones: number, at: string, lines = 10) => ({
      id,
      userId,
      exerciseId,
      clones,
      unwraps: 0,
      lines,
      createdAt: new Date(at),
    })
    const xp = (id: string, userId: string, ref: string, amount = 25) => ({ id, userId, amount, reason: "exercise", ref })
    const zero = async (db: Awaited<ReturnType<typeof setup>>, userId = "u1") =>
      byId(await badges(db, userId, NOW), "zero-clones").earnedAt

    it("needs a module 4+ exercise: a module 3 exercise with XP and 0 clones doesn't count", async () => {
      const db = await setup()
      await db.insert(exercise).values(ex("e3", "u1", "control-flow-functions"))
      await db.insert(xpEvent).values(xp("x1", "u1", "exercise:e3"))
      await db.insert(codeReview).values(review("r1", "u1", "e3", 0, "2026-12-02T10:00:00Z"))
      expect(await zero(db)).toBeNull()
    })

    it("needs a positive XP event for that exercise", async () => {
      const db = await setup()
      await db.insert(exercise).values([ex("e4", "u1", "ownership-borrowing"), ex("e5", "u1", "structs-enums")])
      await db.insert(codeReview).values(review("r1", "u1", "e4", 0, "2026-12-02T10:00:00Z"))
      expect(await zero(db)).toBeNull()
      // XP for another exercise, or a 0-XP solution-shown row, doesn't count.
      await db.insert(xpEvent).values([xp("x1", "u1", "exercise:e5"), xp("x2", "u1", "exercise:e4", 0)])
      expect(await zero(db)).toBeNull()
    })

    it("needs 0 clones, and a review with no exercise doesn't count", async () => {
      const db = await setup()
      await db.insert(exercise).values(ex("e4", "u1", "ownership-borrowing"))
      await db.insert(xpEvent).values(xp("x1", "u1", "exercise:e4"))
      await db.insert(codeReview).values([
        review("r1", "u1", "e4", 2, "2026-12-02T10:00:00Z"),
        review("r2", "u1", null, 0, "2026-12-02T11:00:00Z"),
      ])
      expect(await zero(db)).toBeNull()
    })

    it("needs at least 5 lines of code (fix 9)", async () => {
      const db = await setup()
      await db.insert(exercise).values(ex("e4", "u1", "ownership-borrowing"))
      await db.insert(xpEvent).values(xp("x1", "u1", "exercise:e4"))
      await db.insert(codeReview).values(review("r1", "u1", "e4", 0, "2026-12-02T10:00:00Z", 4))
      expect(await zero(db)).toBeNull()
      await db.insert(codeReview).values(review("r2", "u1", "e4", 0, "2026-12-03T10:00:00Z", 5))
      expect(await zero(db)).toEqual(new Date("2026-12-03T10:00:00Z"))
    })

    it("is earned at the earliest qualifying review", async () => {
      const db = await setup()
      await db.insert(exercise).values([ex("e4", "u1", "ownership-borrowing"), ex("e6", "u1", "error-handling")])
      await db.insert(xpEvent).values([xp("x1", "u1", "exercise:e4"), xp("x2", "u1", "exercise:e6")])
      await db.insert(codeReview).values([
        review("r1", "u1", "e6", 0, "2026-12-04T10:00:00Z"),
        review("r2", "u1", "e4", 0, "2026-12-03T10:00:00Z"),
        review("r3", "u1", "e4", 1, "2026-12-01T10:00:00Z"),
      ])
      expect(await zero(db)).toEqual(new Date("2026-12-03T10:00:00Z"))
    })

    it("a boss exercise counts through its module's boss XP", async () => {
      const db = await setup()
      await db.insert(exercise).values([ex("b4", "u1", "ownership-borrowing", "boss"), ex("e4", "u1", "ownership-borrowing")])
      await db.insert(xpEvent).values(xp("x1", "u1", "boss:ownership-borrowing", 150))
      // A plain exercise in the same module doesn't ride on the boss's XP.
      await db.insert(codeReview).values(review("r1", "u1", "e4", 0, "2026-12-02T10:00:00Z"))
      expect(await zero(db)).toBeNull()
      await db.insert(codeReview).values(review("r2", "u1", "b4", 0, "2026-12-03T10:00:00Z"))
      expect(await zero(db)).toEqual(new Date("2026-12-03T10:00:00Z"))
    })

    it("is per user: another user's review, XP or exercise doesn't count", async () => {
      const db = await setup()
      await db.insert(exercise).values(ex("e4", "u2", "ownership-borrowing"))
      await db.insert(xpEvent).values(xp("x1", "u2", "exercise:e4"))
      await db.insert(codeReview).values(review("r1", "u2", "e4", 0, "2026-12-02T10:00:00Z"))
      expect(await zero(db, "u1")).toBeNull()
      expect(await zero(db, "u2")).toEqual(new Date("2026-12-02T10:00:00Z"))
      // u1's review pointing at u2's exercise, with u1 XP under that ref, still doesn't count.
      await db.insert(xpEvent).values(xp("x2", "u1", "exercise:e4"))
      await db.insert(codeReview).values(review("r2", "u1", "e4", 0, "2026-12-02T10:00:00Z"))
      expect(await zero(db, "u1")).toBeNull()
    })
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
