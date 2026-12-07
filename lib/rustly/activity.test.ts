import { describe, expect, it } from "vitest"
import { activity, activityFrom, getWeeklyGoal, setWeeklyGoal, weekSessions, WEEKLY_GOAL_DEFAULT } from "./activity"
import { createTestDb } from "./db/client"
import { chatMessage, chatThread, user } from "./db/schema"

const u = (iso: string) => ({ role: "user" as const, at: new Date(iso) })
const a = (iso: string) => ({ role: "assistant" as const, at: new Date(iso) })

describe("activityFrom", () => {
  it("is empty for no history", () => {
    const r = activityFrom([], 5, "2026-12-06")
    expect(r.sessionDays).toEqual([])
    expect(r.sessionsTotal).toBe(0)
    expect(r.thisWeek).toEqual({ done: 0, goal: 5 })
    expect(r.timeSpentMinutes).toBe(0)
    expect(r.grid).toHaveLength(84)
    expect(r.grid.every((c) => c.level === 0)).toBe(true)
    expect(r.grid[83].date).toBe("2026-12-06")
    expect(r.grid[0].date).toBe("2026-09-14")
  })

  it("counts a session day once per UTC day and ignores assistant-only days", () => {
    const r = activityFrom(
      [u("2026-12-01T10:00:00Z"), u("2026-12-01T11:00:00Z"), a("2026-12-02T10:00:00Z"), u("2026-12-03T00:00:00Z")],
      5,
      "2026-12-06",
    )
    expect(r.sessionDays).toEqual(["2026-12-01", "2026-12-03"])
    expect(r.sessionsTotal).toBe(2)
  })

  it("counts gaps: 9 min as 9, 25 as 10, 40 as 0, both roles", () => {
    const base = Date.parse("2026-12-01T10:00:00Z")
    const at = (min: number) => new Date(base + min * 60_000).toISOString()
    expect(activityFrom([u(at(0)), a(at(9))], 5, "2026-12-06").timeSpentMinutes).toBe(9)
    expect(activityFrom([u(at(0)), a(at(25))], 5, "2026-12-06").timeSpentMinutes).toBe(10)
    expect(activityFrom([u(at(0)), a(at(40))], 5, "2026-12-06").timeSpentMinutes).toBe(0)
    expect(activityFrom([u(at(0))], 5, "2026-12-06").timeSpentMinutes).toBe(0)
  })

  it("sorts messages by time before taking gaps", () => {
    expect(
      activityFrom([a("2026-12-01T10:09:00Z"), u("2026-12-01T10:00:00Z"), u("2026-12-01T10:12:00Z")], 5, "2026-12-06")
        .timeSpentMinutes,
    ).toBe(12)
  })

  it("puts Sunday 23:59 UTC in its week and Monday 00:01 UTC in the next", () => {
    // 2026-12-06 is a Sunday; the week is Mon 2026-11-30 .. Sun 2026-12-06.
    const msgs = [u("2026-12-06T23:59:00Z"), u("2026-12-07T00:01:00Z"), u("2026-11-29T23:59:00Z")]
    expect(activityFrom(msgs, 5, "2026-12-06").thisWeek.done).toBe(1)
    expect(activityFrom(msgs, 5, "2026-12-07").thisWeek.done).toBe(1)
    expect(activityFrom(msgs, 5, "2026-12-07").sessionDays).toContain("2026-12-07")
  })

  it("buckets levels 0 / 1-2 / 3-5 / 6-10 / 11+ by learner messages", () => {
    const day = (d: string, n: number) =>
      Array.from({ length: n }, (_, i) => u(`${d}T10:${String(i).padStart(2, "0")}:00Z`))
    const r = activityFrom(
      [...day("2026-12-01", 1), ...day("2026-12-02", 2), ...day("2026-12-03", 3), ...day("2026-12-04", 5),
        ...day("2026-12-05", 6), ...day("2026-12-06", 11), a("2026-11-30T10:00:00Z")],
      5,
      "2026-12-06",
    )
    const lv = (d: string) => r.grid.find((c) => c.date === d)!.level
    expect([lv("2026-11-30"), lv("2026-12-01"), lv("2026-12-02"), lv("2026-12-03"), lv("2026-12-04")]).toEqual([0, 1, 1, 2, 2])
    expect([lv("2026-12-05"), lv("2026-12-06")]).toEqual([3, 4])
    expect(day("2026-12-01", 10).length && activityFrom(day("2026-12-01", 10), 5, "2026-12-06").grid.find((c) => c.date === "2026-12-01")!.level).toBe(3)
  })

  it("drops sessions outside the grid from the grid but keeps them in totals", () => {
    const r = activityFrom([u("2026-01-01T10:00:00Z")], 5, "2026-12-06")
    expect(r.sessionsTotal).toBe(1)
    expect(r.grid.every((c) => c.level === 0)).toBe(true)
  })
})

async function setup() {
  const db = await createTestDb()
  await db.insert(user).values([
    { id: "u1", name: "A", email: "a@example.com" },
    { id: "u2", name: "B", email: "b@example.com" },
  ])
  return db
}

describe("weekly goal", () => {
  it("defaults to 5, saves, updates and scopes by user", async () => {
    const db = await setup()
    expect(await getWeeklyGoal(db, "u1")).toBe(WEEKLY_GOAL_DEFAULT)
    await setWeeklyGoal(db, "u1", 3)
    await setWeeklyGoal(db, "u1", 4)
    expect(await getWeeklyGoal(db, "u1")).toBe(4)
    expect(await getWeeklyGoal(db, "u2")).toBe(5)
  })

  it.each([0, 8, 2.5, NaN, -1])("rejects %s", async (n) => {
    const db = await setup()
    await expect(setWeeklyGoal(db, "u1", n)).rejects.toThrow("Pick 1 to 7 sessions a week.")
  })
})

describe("activity", () => {
  it("reads only this user's messages across threads and uses the saved goal", async () => {
    const db = await setup()
    await db.insert(chatThread).values([
      { id: "t1", userId: "u1", moduleId: "m1" },
      { id: "t2", userId: "u1", moduleId: "m2" },
      { id: "t3", userId: "u2", moduleId: "m1" },
    ])
    const row = (id: string, threadId: string, userId: string, role: string, at: string, pos: number) => ({
      id, threadId, userId, messageId: id, message: { id, role, parts: [] }, position: pos, createdAt: new Date(at),
    })
    await db.insert(chatMessage).values([
      row("a", "t1", "u1", "user", "2026-12-02T10:00:00Z", 0),
      row("b", "t2", "u1", "assistant", "2026-12-02T10:05:00Z", 0),
      row("c", "t1", "u1", "assistant", "2026-12-02T10:08:00Z", 1),
      row("d", "t3", "u2", "user", "2026-12-03T10:00:00Z", 0),
    ])
    await setWeeklyGoal(db, "u1", 3)
    const r = await activity(db, "u1", new Date("2026-12-06T12:00:00Z"))
    expect(r.sessionDays).toEqual(["2026-12-02"])
    expect(r.thisWeek).toEqual({ done: 1, goal: 3 })
    expect(r.timeSpentMinutes).toBe(8)
    const none = await activity(db, "u2", new Date("2026-12-06T12:00:00Z"))
    expect(none.sessionDays).toEqual(["2026-12-03"])
    expect(none.thisWeek.goal).toBe(5)
  })
})

describe("weekSessions", () => {
  const row = (id: string, threadId: string, userId: string, role: string, at: string, pos: number) => ({
    id, threadId, userId, messageId: id, message: { id, role, parts: [] }, position: pos, createdAt: new Date(at),
  })
  async function seeded() {
    const db = await setup()
    await db.insert(chatThread).values([
      { id: "t1", userId: "u1", moduleId: "m1" },
      { id: "t2", userId: "u1", moduleId: "m2" },
      { id: "t3", userId: "u2", moduleId: "m1" },
    ])
    // Week of 2026-11-30 (Mon) .. 2026-12-06 (Sun).
    await db.insert(chatMessage).values([
      row("a", "t1", "u1", "user", "2026-11-29T23:59:00Z", 0), // last week
      row("b", "t1", "u1", "user", "2026-11-30T00:00:00Z", 1), // Monday 00:00 counts
      row("c", "t2", "u1", "user", "2026-11-30T09:00:00Z", 0), // same day, other thread
      row("d", "t1", "u1", "assistant", "2026-12-01T09:00:00Z", 2), // assistant only
      row("e", "t1", "u1", "user", "2026-12-03T09:00:00Z", 3),
      row("f", "t3", "u2", "user", "2026-12-04T09:00:00Z", 0), // another user
    ])
    return db
  }
  it("counts distinct UTC days this ISO week with a learner message, scoped by user, with the goal", async () => {
    const db = await seeded()
    await setWeeklyGoal(db, "u1", 3)
    const now = new Date("2026-12-06T12:00:00Z")
    expect(await weekSessions(db, "u1", now)).toEqual({ done: 2, goal: 3 })
    expect(await weekSessions(db, "u2", now)).toEqual({ done: 1, goal: 5 })
  })
  it("starts the next week on Monday 00:00 UTC", async () => {
    const db = await seeded()
    expect((await weekSessions(db, "u1", new Date("2026-12-07T00:01:00Z"))).done).toBe(0)
  })
  it("agrees with activityFrom().thisWeek", async () => {
    const db = await seeded()
    for (const iso of ["2026-12-02T12:00:00Z", "2026-12-06T23:00:00Z", "2026-12-07T12:00:00Z"]) {
      const now = new Date(iso)
      expect(await weekSessions(db, "u1", now)).toEqual((await activity(db, "u1", now)).thisWeek)
    }
  })
})
