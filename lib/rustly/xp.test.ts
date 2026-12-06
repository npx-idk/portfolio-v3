import { eq, sql } from "drizzle-orm"
import { describe, expect, it } from "vitest"
import { loadBackbone } from "./backbone"
import { createTestDb } from "./db/client"
import { attempt, exercise, hintEvent, user, xpEvent } from "./db/schema"
import { saveExercise } from "./exercises"
import { exerciseInput } from "./__fixtures__/exercise"
import { unlockedModules } from "./mastery"
import { savePlanVersion, type Plan } from "./plan"
import { tutorTools } from "./tutor/tools"
import { awardXp, LEVELS, levelFor, passDays, totalXp, xpFor, xpStats } from "./xp"

const backbone = loadBackbone()

async function run<I, O>(
  t: { execute?: (input: I, options: never) => O | PromiseLike<O> | AsyncIterable<O> },
  input: I,
): Promise<O> {
  return (await t.execute!(input, { toolCallId: "call-1", messages: [] } as never)) as O
}

const base = { passed: true, firstTry: false, finalHintUsed: false, solutionShown: false }

describe("xpFor", () => {
  it.each([
    [{ ...base, kind: "check" as const }, 10],
    [{ ...base, kind: "check" as const, firstTry: true }, 10],
    [{ ...base, kind: "exercise" as const }, 25],
    [{ ...base, kind: "exercise" as const, firstTry: true }, 35],
    [{ ...base, kind: "boss" as const }, 150],
    [{ ...base, kind: "boss" as const, firstTry: true }, 160],
    [{ ...base, kind: "exercise" as const, firstTry: true, finalHintUsed: true }, 17],
    [{ ...base, kind: "exercise" as const, finalHintUsed: true }, 12],
    [{ ...base, kind: "boss" as const, firstTry: true, finalHintUsed: true }, 80],
    [{ ...base, kind: "exercise" as const, firstTry: true, solutionShown: true }, 0],
    [{ ...base, kind: "exercise" as const, passed: false }, 0],
    [{ ...base, kind: "check" as const, passed: false }, 0],
  ])("%o -> %i", (input, xp) => {
    expect(xpFor(input)).toBe(xp)
  })
})

describe("levelFor", () => {
  it("has 8 named levels from Rookie Crab to Ferris Knight", () => {
    expect(LEVELS).toEqual([
      "Rookie Crab",
      "Hatchling",
      "Shell Scout",
      "Cargo Cadet",
      "Match Maker",
      "Trait Tamer",
      "Borrow Checker Whisperer",
      "Ferris Knight",
    ])
  })

  it("L1 at 0, L2 at 100, then each gap x1.4 rounded to 10", () => {
    expect(levelFor(0)).toEqual({ level: 1, name: "Rookie Crab", floor: 0, next: 100 })
    expect(levelFor(99)).toEqual({ level: 1, name: "Rookie Crab", floor: 0, next: 100 })
    expect(levelFor(100)).toEqual({ level: 2, name: "Hatchling", floor: 100, next: 240 })
    expect(levelFor(239)).toMatchObject({ level: 2 })
    expect(levelFor(240)).toEqual({ level: 3, name: "Shell Scout", floor: 240, next: 440 })
    expect(levelFor(440)).toMatchObject({ level: 4, floor: 440, next: 720 })
    expect(levelFor(720)).toMatchObject({ level: 5, floor: 720, next: 1110 })
    expect(levelFor(1110)).toMatchObject({ level: 6, floor: 1110, next: 1660 })
    expect(levelFor(1660)).toMatchObject({ level: 7, name: "Borrow Checker Whisperer", floor: 1660, next: 2430 })
  })

  it("the last level has next: null", () => {
    expect(levelFor(2430)).toEqual({ level: 8, name: "Ferris Knight", floor: 2430, next: null })
    expect(levelFor(1_000_000)).toMatchObject({ level: 8, next: null })
  })
})

async function setup() {
  const db = await createTestDb()
  await db.insert(user).values([
    { id: "u1", name: "U", email: "u@example.com" },
    { id: "u2", name: "V", email: "v@example.com" },
  ])
  return db
}

describe("xpStats", () => {
  it("is zero with no events", async () => {
    expect(await xpStats(await setup(), "u1")).toEqual({ exercisesPassed: 0, firstTryPasses: 0 })
  })

  it("counts exercise and boss passes with XP > 0, and first-try passes, for this user only", async () => {
    const db = await setup()
    await db.insert(xpEvent).values([
      { id: "a", userId: "u1", amount: 35, reason: "r", ref: "exercise:e1", detail: "first-try" },
      { id: "b", userId: "u1", amount: 25, reason: "r", ref: "exercise:e2", detail: "passed" },
      { id: "c", userId: "u1", amount: 160, reason: "r", ref: "boss:m1", detail: "first-try" },
      { id: "d", userId: "u1", amount: 0, reason: "r", ref: "exercise:e3", detail: "solution-shown" },
      { id: "e", userId: "u1", amount: 10, reason: "r", ref: "check:l1:1" },
      { id: "f", userId: "u2", amount: 35, reason: "r", ref: "exercise:e1", detail: "first-try" },
    ])
    expect(await xpStats(db, "u1")).toEqual({ exercisesPassed: 3, firstTryPasses: 2 })
    expect(await xpStats(db, "u2")).toEqual({ exercisesPassed: 1, firstTryPasses: 1 })
  })

  it("does not count a first-try detail on another ref or with no XP", async () => {
    const db = await setup()
    await db.insert(xpEvent).values([
      { id: "a", userId: "u1", amount: 10, reason: "r", ref: "check:l1:1", detail: "first-try" },
      { id: "b", userId: "u1", amount: 0, reason: "r", ref: "exercise:e9", detail: "first-try" },
    ])
    expect(await xpStats(db, "u1")).toEqual({ exercisesPassed: 0, firstTryPasses: 0 })
  })
})

describe("awardXp, totalXp, passDays", () => {
  it("awards once per ref", async () => {
    const db = await setup()
    expect(await awardXp(db, "u1", { amount: 35, reason: "r", ref: "exercise:e1" })).toEqual({ awarded: true })
    expect(await awardXp(db, "u1", { amount: 35, reason: "r", ref: "exercise:e1" })).toEqual({ awarded: false })
    expect(await awardXp(db, "u2", { amount: 25, reason: "r", ref: "exercise:e1" })).toEqual({ awarded: true })
    expect(await totalXp(db, "u1")).toBe(35)
    expect(await totalXp(db, "u2")).toBe(25)
  })

  it("totalXp is 0 with no events", async () => {
    expect(await totalXp(await setup(), "u1")).toBe(0)
  })

  it("passDays: distinct UTC days of exercise/boss events with XP > 0", async () => {
    const db = await setup()
    await db.insert(xpEvent).values([
      { id: "a", userId: "u1", amount: 25, reason: "r", ref: "exercise:1", createdAt: new Date("2026-12-04T23:59:00Z") },
      { id: "b", userId: "u1", amount: 150, reason: "r", ref: "boss:2", createdAt: new Date("2026-12-05T00:01:00Z") },
      { id: "c", userId: "u1", amount: 25, reason: "r", ref: "exercise:3", createdAt: new Date("2026-12-05T10:00:00Z") },
      { id: "d", userId: "u1", amount: 10, reason: "r", ref: "check:l:1", createdAt: new Date("2026-12-06T10:00:00Z") },
      { id: "e", userId: "u1", amount: 0, reason: "r", ref: "exercise:4", createdAt: new Date("2026-12-07T10:00:00Z") },
      { id: "f", userId: "u2", amount: 25, reason: "r", ref: "exercise:5", createdAt: new Date("2026-12-08T10:00:00Z") },
    ])
    expect(await passDays(db, "u1")).toEqual(["2026-12-04", "2026-12-05"])
  })
})

function makePlan(): Plan {
  return {
    learner: { background: "TS", goals: "Ship Rust", hoursPerWeek: 5 },
    modules: backbone.modules.map((m, i) =>
      i < 3
        ? {
            moduleId: m.id,
            detail: "lessons" as const,
            lessons: [
              {
                id: `${m.id}_1`,
                title: `${m.title} basics`,
                goal: "Use it",
                concepts: m.concepts.map((c) => c.id),
                exercise: "Write a small program",
                minutes: 30,
                kind: "core" as const,
              },
            ],
          }
        : { moduleId: m.id, detail: "outline" as const, lessons: [], outline: "Later." },
    ),
  }
}

const NOW = new Date("2026-12-06T12:00:00Z")

async function toolSetup() {
  const db = await setup()
  const tools = tutorTools({ db, userId: "u1", moduleId: "getting-started" }, backbone, { now: () => NOW })
  const id = await makeExercise(db, "2026-12-06T10:00:00Z")
  return { db, tools, id }
}

/** An exercise of u1's created at `at` (fixed, so evidence windows are deterministic). */
async function makeExercise(
  db: Awaited<ReturnType<typeof setup>>,
  at: string,
  extra: Parameters<typeof exerciseInput>[0] = {},
  moduleId: string | null = null,
): Promise<string> {
  const { id } = await saveExercise(db, "u1", exerciseInput(extra), "verified", { moduleId })
  await db.update(exercise).set({ createdAt: new Date(at) }).where(eq(exercise.id, id))
  return id
}

async function paste(
  db: Awaited<ReturnType<typeof setup>>,
  status: "pass" | "fail" | "compile_error",
  at: string,
  userId = "u1",
  lessonId: string | null = null,
) {
  await db.insert(attempt).values({ id: `${userId}-${at}`, userId, status, lessonId, createdAt: new Date(at) })
}

const exerciseCall = (exerciseId: string, extra: Record<string, unknown> = {}) => ({
  kind: "exercise" as const,
  passed: true,
  firstTry: true,
  exerciseId,
  evidence: "tests 1/1",
  solutionShown: false,
  ...extra,
})

const NO_PASS = "No passing cargo output pasted since this exercise was created."

describe("recordResult", () => {
  it("awards an exercise passed first try once, however often it's called", async () => {
    const { db, tools, id } = await toolSetup()
    await paste(db, "pass", "2026-12-06T11:00:00Z")
    const first = await run(tools.recordResult, exerciseCall(id))
    expect(first).toMatchObject({
      awarded: true,
      xp: 35,
      kind: "exercise",
      firstTry: true,
      total: 35,
      level: { level: 1, name: "Rookie Crab", floor: 0, next: 100 },
      streak: { current: 1, best: 1 },
    })
    const again = await run(tools.recordResult, exerciseCall(id))
    expect(again).toMatchObject({ awarded: false, xp: 0, total: 35 })
    const both = await Promise.all([run(tools.recordResult, exerciseCall(id)), run(tools.recordResult, exerciseCall(id))])
    expect(both.filter((r) => (r as { awarded: boolean }).awarded)).toHaveLength(0)
    expect(await db.select().from(xpEvent)).toHaveLength(1)
    expect((await db.select().from(xpEvent))[0].ref).toBe(`exercise:${id}`)
  })

  it("two parallel first calls award once", async () => {
    const { db, tools, id } = await toolSetup()
    await paste(db, "pass", "2026-12-06T11:00:00Z")
    const both = await Promise.all([run(tools.recordResult, exerciseCall(id)), run(tools.recordResult, exerciseCall(id))])
    expect(both.filter((r) => (r as { awarded: boolean }).awarded)).toHaveLength(1)
    expect(await totalXp(db, "u1")).toBe(35)
  })

  it("ignores the model's passed/firstTry: no attempts means no XP", async () => {
    const { db, tools, id } = await toolSetup()
    expect(await run(tools.recordResult, exerciseCall(id))).toEqual({ awarded: false, xp: 0, reason: NO_PASS })
    expect(await db.select().from(xpEvent)).toHaveLength(0)
  })

  it("no XP when the latest attempt since the exercise was created failed", async () => {
    const { db, tools, id } = await toolSetup()
    await paste(db, "pass", "2026-12-06T10:30:00Z")
    await paste(db, "fail", "2026-12-06T11:00:00Z")
    expect(await run(tools.recordResult, exerciseCall(id))).toEqual({ awarded: false, xp: 0, reason: NO_PASS })
  })

  it("attempts before the exercise was created, or by another user, don't count", async () => {
    const { db, tools, id } = await toolSetup()
    await paste(db, "pass", "2026-12-06T09:00:00Z")
    await paste(db, "pass", "2026-12-06T11:00:00Z", "u2")
    expect(await run(tools.recordResult, exerciseCall(id))).toEqual({ awarded: false, xp: 0, reason: NO_PASS })
  })

  it("not first try when an earlier attempt failed, whatever the model says", async () => {
    const { db, tools, id } = await toolSetup()
    await paste(db, "compile_error", "2026-12-06T10:30:00Z")
    await paste(db, "pass", "2026-12-06T11:00:00Z")
    expect(await run(tools.recordResult, exerciseCall(id, { firstTry: true }))).toMatchObject({
      awarded: true,
      xp: 25,
      firstTry: false,
    })
  })

  it("halves XP when the final hint was revealed", async () => {
    const { db, tools, id } = await toolSetup()
    await db.insert(hintEvent).values([1, 2, 3].map((level) => ({ id: `h${level}`, userId: "u1", exerciseId: id, level })))
    await paste(db, "pass", "2026-12-06T11:00:00Z")
    expect(await run(tools.recordResult, exerciseCall(id))).toMatchObject({ awarded: true, xp: 17, finalHintUsed: true })
  })

  it("writes the detail column: first-try, passed, final-hint, solution-shown", async () => {
    const { db, tools, id } = await toolSetup()
    await paste(db, "pass", "2026-12-06T10:10:00Z")
    await run(tools.recordResult, exerciseCall(id))
    const b = await makeExercise(db, "2026-12-06T10:20:00Z")
    await paste(db, "fail", "2026-12-06T10:21:00Z")
    await paste(db, "pass", "2026-12-06T10:22:00Z")
    await run(tools.recordResult, exerciseCall(b))
    const c = await makeExercise(db, "2026-12-06T10:30:00Z")
    await db.insert(hintEvent).values({ id: "hc", userId: "u1", exerciseId: c, level: 3 })
    await paste(db, "pass", "2026-12-06T10:31:00Z")
    await run(tools.recordResult, exerciseCall(c))
    const d = await makeExercise(db, "2026-12-06T10:40:00Z")
    await run(tools.recordResult, exerciseCall(d, { solutionShown: true }))
    const rows = await db.select({ ref: xpEvent.ref, detail: xpEvent.detail }).from(xpEvent)
    const detail = (x: string) => rows.find((r) => r.ref === `exercise:${x}`)?.detail
    expect([detail(id), detail(b), detail(c), detail(d)]).toEqual(["first-try", "passed", "final-hint", "solution-shown"])
  })

  it("a boss exercise gets boss XP and a boss:<moduleId> ref", async () => {
    const { db, tools } = await toolSetup()
    const id = await makeExercise(db, "2026-12-06T12:00:00Z", { kind: "boss" }, "getting-started")
    await paste(db, "pass", "2026-12-06T13:00:00Z")
    expect(await run(tools.recordResult, exerciseCall(id, { kind: "boss" }))).toMatchObject({ xp: 160, kind: "boss" })
    expect((await db.select().from(xpEvent))[0].ref).toBe("boss:getting-started")
  })

  it("a module's boss pays once: a second boss for the same module earns 0", async () => {
    const { db, tools } = await toolSetup()
    const first = await makeExercise(db, "2026-12-06T12:00:00Z", { kind: "boss" }, "getting-started")
    await paste(db, "pass", "2026-12-06T12:30:00Z")
    expect(await run(tools.recordResult, exerciseCall(first, { kind: "boss" }))).toMatchObject({ awarded: true, xp: 160 })
    const second = await makeExercise(db, "2026-12-06T13:00:00Z", { kind: "boss" }, "getting-started")
    await paste(db, "pass", "2026-12-06T13:30:00Z")
    expect(await run(tools.recordResult, exerciseCall(second, { kind: "boss" }))).toMatchObject({ awarded: false, xp: 0 })
    expect(await totalXp(db, "u1")).toBe(160)
    // Another module's boss still pays.
    const other = await makeExercise(db, "2026-12-06T14:00:00Z", { kind: "boss" }, "ownership")
    await paste(db, "pass", "2026-12-06T14:30:00Z")
    expect(await run(tools.recordResult, exerciseCall(other, { kind: "boss" }))).toMatchObject({ awarded: true, xp: 160 })
  })

  it("a shown solution records 0 XP under the ref, blocks a later award and keeps no streak", async () => {
    const { db, tools, id } = await toolSetup()
    await paste(db, "pass", "2026-12-06T11:00:00Z")
    expect(await run(tools.recordResult, exerciseCall(id, { solutionShown: true }))).toMatchObject({
      awarded: false,
      xp: 0,
      total: 0,
      streak: { current: 0 },
    })
    const rows = await db.select().from(xpEvent)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ amount: 0, ref: `exercise:${id}` })
    expect(await run(tools.recordResult, exerciseCall(id))).toMatchObject({ awarded: false, xp: 0 })
    expect(await totalXp(db, "u1")).toBe(0)
  })

  it("a solution shown before any pass blocks XP for that exercise for good", async () => {
    const { db, tools, id } = await toolSetup()
    expect(await run(tools.recordResult, exerciseCall(id, { solutionShown: true }))).toMatchObject({
      awarded: false,
      xp: 0,
      reason: "The solution was shown, so this exercise earns no XP.",
    })
    expect(await db.select().from(xpEvent)).toEqual([expect.objectContaining({ amount: 0, ref: `exercise:${id}` })])
    await paste(db, "pass", "2026-12-06T11:00:00Z")
    expect(await run(tools.recordResult, exerciseCall(id))).toMatchObject({ awarded: false, xp: 0 })
    expect(await totalXp(db, "u1")).toBe(0)
  })

  it("a boss solution shown, then a pass: 0 XP, the row becomes passed-after-solution, the next module unlocks", async () => {
    const { db, tools } = await toolSetup()
    const [m1, m2, m3] = backbone.modules
    const id = await makeExercise(db, "2026-12-06T12:00:00Z", { kind: "boss" }, m1.id)
    await run(tools.recordResult, exerciseCall(id, { kind: "boss", solutionShown: true }))
    expect(await unlockedModules(db, "u1", backbone)).toEqual([m1.id])
    await paste(db, "pass", "2026-12-06T12:30:00Z")
    expect(await run(tools.recordResult, exerciseCall(id, { kind: "boss" }))).toMatchObject({ awarded: false, xp: 0 })
    const rows = await db.select().from(xpEvent)
    expect(rows).toEqual([expect.objectContaining({ ref: `boss:${m1.id}`, amount: 0, detail: "passed-after-solution" })])
    expect(await totalXp(db, "u1")).toBe(0)
    expect(await unlockedModules(db, "u1", backbone)).toEqual([m1.id, m2.id])
    expect(await unlockedModules(db, "u1", backbone)).not.toContain(m3.id)
  })

  it("a boss solution shown with no pass does not unlock the next module", async () => {
    const { db, tools } = await toolSetup()
    const [m1] = backbone.modules
    const id = await makeExercise(db, "2026-12-06T12:00:00Z", { kind: "boss" }, m1.id)
    await run(tools.recordResult, exerciseCall(id, { kind: "boss", solutionShown: true }))
    await paste(db, "fail", "2026-12-06T12:30:00Z")
    expect(await run(tools.recordResult, exerciseCall(id, { kind: "boss" }))).toMatchObject({ awarded: false, xp: 0 })
    expect((await db.select().from(xpEvent))[0]).toMatchObject({ amount: 0, detail: "solution-shown" })
    expect(await unlockedModules(db, "u1", backbone)).toEqual([m1.id])
  })

  it("a pass made after a newer exercise exists doesn't award the older one", async () => {
    const { db, tools, id } = await toolSetup()
    const newer = await makeExercise(db, "2026-12-06T11:00:00Z")
    await paste(db, "pass", "2026-12-06T11:30:00Z")
    expect(await run(tools.recordResult, exerciseCall(id))).toEqual({ awarded: false, xp: 0, reason: NO_PASS })
    expect(await run(tools.recordResult, exerciseCall(newer))).toMatchObject({ awarded: true, xp: 35 })
  })

  it("an older exercise still pays for a pass inside its own window", async () => {
    const { db, tools, id } = await toolSetup()
    await paste(db, "pass", "2026-12-06T10:30:00Z")
    await makeExercise(db, "2026-12-06T11:00:00Z")
    await paste(db, "fail", "2026-12-06T11:30:00Z")
    expect(await run(tools.recordResult, exerciseCall(id))).toMatchObject({ awarded: true, xp: 35, firstTry: true })
  })

  it("the window is time only: a failure tagged with another lesson inside it counts against firstTry", async () => {
    const { db, tools, id } = await toolSetup()
    await paste(db, "fail", "2026-12-06T10:15:00Z", "u1", "some-other-lesson")
    await paste(db, "pass", "2026-12-06T10:30:00Z", "u1", "ownership-1")
    expect(await run(tools.recordResult, exerciseCall(id))).toMatchObject({ awarded: true, xp: 25, firstTry: false })
  })

  it("the window is time only: a pass tagged with another lesson inside it pays", async () => {
    const { db, tools, id } = await toolSetup()
    await paste(db, "pass", "2026-12-06T11:00:00Z", "u1", "some-other-lesson")
    expect(await run(tools.recordResult, exerciseCall(id))).toMatchObject({ awarded: true, xp: 35, firstTry: true })
  })

  it("firstTry ignores failures that belong to the newer exercise", async () => {
    const { db, tools, id } = await toolSetup()
    await paste(db, "pass", "2026-12-06T10:30:00Z")
    const newer = await makeExercise(db, "2026-12-06T11:00:00Z")
    await paste(db, "fail", "2026-12-06T11:15:00Z")
    await paste(db, "pass", "2026-12-06T11:30:00Z")
    // The 11:15 failure is the newer exercise's: the older one stays first try, the newer one isn't.
    expect(await run(tools.recordResult, exerciseCall(id))).toMatchObject({ awarded: true, xp: 35, firstTry: true })
    expect(await run(tools.recordResult, exerciseCall(newer))).toMatchObject({ awarded: true, xp: 25, firstTry: false })
  })

  describe("microsecond timestamps (Neon's now())", () => {
    /** Sets created_at with microseconds in SQL: a JS Date would keep only milliseconds. */
    async function exerciseAt(db: Awaited<ReturnType<typeof setup>>, at: string): Promise<string> {
      const { id } = await saveExercise(db, "u1", exerciseInput(), "verified")
      await db.execute(sql`update exercise set created_at = ${at}::timestamptz where id = ${id}`)
      return id
    }
    async function attemptAt(db: Awaited<ReturnType<typeof setup>>, status: "pass" | "fail", at: string) {
      await db.execute(
        sql`insert into attempt (id, user_id, status, created_at) values (${`a-${at}`}, 'u1', ${status}, ${at}::timestamptz)`,
      )
    }

    it("a later pass pays: the exercise is not its own next exercise", async () => {
      const db = await setup()
      const tools = tutorTools({ db, userId: "u1", moduleId: "getting-started" }, backbone, { now: () => NOW })
      const id = await exerciseAt(db, "2026-12-06T10:00:00.123456Z")
      await attemptAt(db, "fail", "2026-12-06T10:00:00.123100Z") // same millisecond, but before the exercise
      await attemptAt(db, "pass", "2026-12-06T10:00:00.123789Z") // same millisecond, after it
      expect(await run(tools.recordResult, exerciseCall(id))).toMatchObject({ awarded: true, xp: 35, firstTry: true })
    })

    it("a pass well after the exercise pays", async () => {
      const db = await setup()
      const tools = tutorTools({ db, userId: "u1", moduleId: "getting-started" }, backbone, { now: () => NOW })
      const id = await exerciseAt(db, "2026-12-06T10:00:00.123456Z")
      await attemptAt(db, "pass", "2026-12-06T11:00:00.000001Z")
      expect(await run(tools.recordResult, exerciseCall(id))).toMatchObject({ awarded: true, xp: 35 })
    })

    it("two exercises with the same created_at don't share a window: (created_at, id) breaks the tie", async () => {
      const db = await setup()
      const tools = tutorTools({ db, userId: "u1", moduleId: "getting-started" }, backbone, { now: () => NOW })
      const at = "2026-12-06T10:00:00.123456Z"
      const [first, second] = [await exerciseAt(db, at), await exerciseAt(db, at)].sort()
      await attemptAt(db, "pass", "2026-12-06T10:30:00.000001Z")
      expect(await run(tools.recordResult, exerciseCall(first))).toEqual({ awarded: false, xp: 0, reason: NO_PASS })
      expect(await run(tools.recordResult, exerciseCall(second))).toMatchObject({ awarded: true, xp: 35 })
    })
  })

  it("refuses an unknown, missing or another user's exercise", async () => {
    const { db, tools, id } = await toolSetup()
    await saveExercise(db, "u2", exerciseInput(), "verified")
    const other = tutorTools({ db, userId: "u2", moduleId: "getting-started" }, backbone)
    expect(await run(other.recordResult, exerciseCall(id))).toMatchObject({ awarded: false, xp: 0 })
    expect(await run(tools.recordResult, exerciseCall("nope"))).toMatchObject({ awarded: false, xp: 0 })
    expect(await run(tools.recordResult, exerciseCall(undefined as never))).toMatchObject({ awarded: false, xp: 0 })
    expect(await db.select().from(xpEvent)).toHaveLength(0)
  })

  describe("check questions", () => {
    const lessonId = `${backbone.modules[0].id}_1`
    const check = (extra: Record<string, unknown> = {}) => ({
      kind: "check" as const,
      passed: true,
      firstTry: true,
      lessonId,
      evidence: "explained moves correctly",
      solutionShown: false,
      ...extra,
    })

    it("awards 10 each, up to 3 per lesson, with refs check:<lessonId>:<n>", async () => {
      const { db, tools } = await toolSetup()
      await savePlanVersion(db, "u1", makePlan(), "r", backbone)
      for (let i = 0; i < 3; i++) expect(await run(tools.recordResult, check())).toMatchObject({ awarded: true, xp: 10 })
      expect(await run(tools.recordResult, check())).toMatchObject({
        awarded: false,
        xp: 0,
        reason: "check XP limit for this lesson reached",
      })
      const refs = (await db.select().from(xpEvent)).map((r) => r.ref).sort()
      expect(refs).toEqual([`check:${lessonId}:1`, `check:${lessonId}:2`, `check:${lessonId}:3`])
      expect(await totalXp(db, "u1")).toBe(30)
      expect(await passDays(db, "u1")).toEqual([])
    })

    it("counts per lesson exactly, even when ids share a prefix or contain _", async () => {
      const { db, tools } = await toolSetup()
      await savePlanVersion(db, "u1", makePlan(), "r", backbone)
      await db.insert(xpEvent).values(
        [1, 2, 3].map((n) => ({ id: `x${n}`, userId: "u1", amount: 10, reason: "r", ref: `check:${lessonId}x:${n}` })),
      )
      expect(await run(tools.recordResult, check())).toMatchObject({ awarded: true, xp: 10 })
    })

    it("a wrong answer earns nothing and uses no slot", async () => {
      const { db, tools } = await toolSetup()
      await savePlanVersion(db, "u1", makePlan(), "r", backbone)
      expect(await run(tools.recordResult, check({ passed: false }))).toMatchObject({ awarded: false, xp: 0 })
      expect(await db.select().from(xpEvent)).toHaveLength(0)
    })

    it("needs a lessonId from the current plan", async () => {
      const { db, tools } = await toolSetup()
      expect(await run(tools.recordResult, check())).toMatchObject({ awarded: false, xp: 0 })
      await savePlanVersion(db, "u1", makePlan(), "r", backbone)
      expect(await run(tools.recordResult, check({ lessonId: "not-a-lesson" }))).toMatchObject({ awarded: false })
      expect(await run(tools.recordResult, check({ lessonId: undefined }))).toMatchObject({ awarded: false })
      expect(await db.select().from(xpEvent)).toHaveLength(0)
    })
  })
})
