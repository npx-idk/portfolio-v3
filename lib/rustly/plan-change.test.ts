import { randomUUID } from "node:crypto"
import { describe, expect, it } from "vitest"
import { loadBackbone } from "./backbone"
import type { CargoResult } from "./cargo-output"
import { createTestDb } from "./db/client"
import { attempt, planProposal, reviewEvent, user, xpEvent } from "./db/schema"
import { masteryFrom } from "./mastery"
import { completeLesson, savePlanVersion, validatePlan, type Lesson, type Plan } from "./plan"
import {
  changeKey,
  diffPlans,
  planSignals,
  recentlyDeclined,
  recordDeclined,
  validatePlanChange,
  type PlanDiffItem,
} from "./plan-change"

const backbone = loadBackbone()
const DAY = 24 * 60 * 60 * 1000

function lesson(id: string, concepts: string[], extra: Partial<Lesson> = {}): Lesson {
  return {
    id,
    title: `Lesson ${id}`,
    goal: "Learn it",
    concepts,
    exercise: "Write a small program",
    minutes: 30,
    kind: "core",
    ...extra,
  }
}

/** Modules 1-3 with two lessons each (first concept, then the rest), the rest outlines. */
function makePlan(): Plan {
  return {
    learner: { background: "TypeScript engineer", goals: "Ship Rust", hoursPerWeek: 5 },
    modules: backbone.modules.map((m, i) =>
      i < 3
        ? {
            moduleId: m.id,
            detail: "lessons" as const,
            lessons: [
              lesson(`${m.id}-a`, m.concepts.slice(0, 1).map((c) => c.id)),
              lesson(`${m.id}-b`, m.concepts.slice(1).map((c) => c.id)),
            ],
          }
        : { moduleId: m.id, detail: "outline" as const, lessons: [], outline: "Later." },
    ),
  }
}

const clone = (p: Plan): Plan => structuredClone(p)
const ctx = (completedLessonIds: string[] = []) => ({ backbone, completedLessonIds })

const m1 = backbone.modules[0]
const m5 = backbone.modules[4]

function withRemedial(plan: Plan): Plan {
  const next = clone(plan)
  next.modules[0].lessons.splice(1, 0, lesson(`${m1.id}-r`, [m1.concepts[0].id], { kind: "remedial" }))
  return next
}

function withModule5Expanded(plan: Plan): Plan {
  const next = clone(plan)
  next.modules[4] = {
    moduleId: m5.id,
    detail: "lessons",
    lessons: [
      lesson(`${m5.id}-a`, m5.concepts.slice(0, 2).map((c) => c.id)),
      lesson(`${m5.id}-b`, m5.concepts.slice(2).map((c) => c.id)),
    ],
  }
  return next
}

describe("validatePlan first option", () => {
  it("allows module 1-3 outlines only when first is false", () => {
    const plan = makePlan()
    plan.modules[2] = { moduleId: plan.modules[2].moduleId, detail: "outline", lessons: [], outline: "x" }
    expect(validatePlan(plan, backbone).join("\n")).toContain("first plan")
    expect(validatePlan(plan, backbone, { first: true }).join("\n")).toContain("first plan")
    expect(validatePlan(plan, backbone, { first: false })).toEqual([])
  })
})

describe("diffPlans", () => {
  it("finds an added lesson", () => {
    const before = makePlan()
    const diff = diffPlans(before, withRemedial(before))
    expect(diff).toContainEqual({ kind: "added", moduleId: m1.id, lesson: expect.objectContaining({ id: `${m1.id}-r` }) })
  })

  it("finds a removed lesson", () => {
    const before = makePlan()
    const after = clone(before)
    const [gone] = after.modules[0].lessons.splice(0, 1)
    expect(diffPlans(before, after)).toContainEqual({ kind: "removed", moduleId: m1.id, lesson: gone })
  })

  it("finds reordered lessons", () => {
    const before = makePlan()
    const after = clone(before)
    after.modules[1].lessons.reverse()
    const id = before.modules[1].moduleId
    expect(diffPlans(before, after)).toEqual([
      { kind: "reordered", moduleId: id, before: [`${id}-a`, `${id}-b`], after: [`${id}-b`, `${id}-a`] },
    ])
  })

  it("finds a changed lesson", () => {
    const before = makePlan()
    const after = clone(before)
    after.modules[0].lessons[1].minutes = 15
    expect(diffPlans(before, after)).toEqual([
      { kind: "changed", moduleId: m1.id, before: before.modules[0].lessons[1], after: after.modules[0].lessons[1] },
    ])
  })

  it("finds an expanded outline module", () => {
    const before = makePlan()
    const after = withModule5Expanded(before)
    expect(diffPlans(before, after)).toEqual([{ kind: "expanded", moduleId: m5.id, lessons: after.modules[4].lessons }])
  })

  it("finds nothing for the same plan", () => {
    expect(diffPlans(makePlan(), makePlan())).toEqual([])
  })
})

describe("validatePlanChange", () => {
  it("accepts adding a remedial lesson", () => {
    const before = makePlan()
    expect(validatePlanChange(before, withRemedial(before), ctx())).toEqual([])
  })

  it("accepts expanding module 5's outline", () => {
    const before = makePlan()
    expect(validatePlanChange(before, withModule5Expanded(before), ctx())).toEqual([])
  })

  it("rejects removing a completed lesson", () => {
    const before = withRemedial(makePlan())
    const after = clone(before)
    after.modules[0].lessons = after.modules[0].lessons.filter((l) => l.id !== `${m1.id}-r`)
    expect(validatePlanChange(before, after, ctx())).toEqual([])
    expect(validatePlanChange(before, after, ctx([`${m1.id}-r`])).join("\n")).toContain(`${m1.id}-r`)
  })

  it("rejects dropping the last lesson covering a required concept", () => {
    const before = makePlan()
    const after = clone(before)
    after.modules[0].lessons = after.modules[0].lessons.slice(1)
    expect(validatePlanChange(before, after, ctx()).join("\n")).toContain(m1.concepts[0].id)
  })

  it("rejects turning a detailed module back into an outline", () => {
    const before = makePlan()
    const after = clone(before)
    after.modules[2] = { moduleId: after.modules[2].moduleId, detail: "outline", lessons: [], outline: "x" }
    expect(validatePlanChange(before, after, ctx()).length).toBeGreaterThan(0)
  })

  it("rejects reordering modules", () => {
    const before = makePlan()
    const after = clone(before)
    ;[after.modules[0], after.modules[1]] = [after.modules[1], after.modules[0]]
    expect(validatePlanChange(before, after, ctx()).join("\n")).toContain("backbone order")
  })

  it("rejects changing the learner block", () => {
    const before = makePlan()
    const after = withRemedial(before)
    after.learner.hoursPerWeek = 10
    expect(validatePlanChange(before, after, ctx()).join("\n")).toContain("learner")
  })

  it("rejects an empty change", () => {
    const before = makePlan()
    expect(validatePlanChange(before, clone(before), ctx()).join("\n")).toContain("no change")
  })
})

describe("changeKey", () => {
  it("is order-independent", () => {
    const a: PlanDiffItem = { kind: "added", moduleId: "m", lesson: lesson("x", []) }
    const b: PlanDiffItem = { kind: "removed", moduleId: "n", lesson: lesson("y", []) }
    expect(changeKey([a, b])).toBe(changeKey([b, a]))
    expect(changeKey([a])).not.toBe(changeKey([b]))
  })
})

async function setup() {
  const db = await createTestDb()
  await db.insert(user).values({ id: "u1", name: "U", email: "u@example.com" })
  await db.insert(user).values({ id: "u2", name: "V", email: "v@example.com" })
  return db
}

describe("declined proposals", () => {
  it("recentlyDeclined is true within 7 days and false after", async () => {
    const db = await setup()
    const diff = diffPlans(makePlan(), withRemedial(makePlan()))
    const key = changeKey(diff)
    expect(await recentlyDeclined(db, "u1", key)).toBe(false)
    await recordDeclined(db, "u1", { key, diff, reason: "more practice", trigger: "repeated-error" })
    expect(await recentlyDeclined(db, "u1", key)).toBe(true)
    expect(await recentlyDeclined(db, "u1", key, new Date(Date.now() + 6 * DAY))).toBe(true)
    expect(await recentlyDeclined(db, "u1", key, new Date(Date.now() + 8 * DAY))).toBe(false)
    expect(await recentlyDeclined(db, "u1", "other")).toBe(false)
    expect(await recentlyDeclined(db, "u2", key)).toBe(false)
  })

  it("recordDeclined is idempotent per tool call", async () => {
    const db = await setup()
    const input = { key: "k", diff: [], reason: "r", trigger: "learner-asked", toolCallId: "call-1" }
    await recordDeclined(db, "u1", input)
    await recordDeclined(db, "u1", input)
    expect(await db.select().from(planProposal)).toHaveLength(1)
  })
})

function result(status: CargoResult["status"], codes: string[] = []): CargoResult {
  return {
    kind: status === "pass" ? "test" : "build",
    status,
    tests: [],
    passed: status === "pass" ? 3 : 0,
    failed: 0,
    diagnostics: codes.map((code) => ({ level: "error", code, message: "boom" })) as CargoResult["diagnostics"],
    truncated: false,
  }
}

async function seedAttempt(
  db: Awaited<ReturnType<typeof setup>>,
  userId: string,
  lessonId: string,
  r: CargoResult,
  at: Date,
) {
  await db.insert(attempt).values({
    id: randomUUID(),
    userId,
    lessonId,
    status: r.status === "unknown" ? "fail" : r.status,
    summary: r,
    createdAt: at,
  })
}

describe("planSignals", () => {
  const E = 'E0382 seen 3 times on lesson "ownership-2"'

  async function threeErrors(db: Awaited<ReturnType<typeof setup>>, t: number) {
    await seedAttempt(db, "u1", "ownership-2", result("compile_error", ["E0382"]), new Date(t))
    await seedAttempt(db, "u1", "ownership-2", result("compile_error", ["E0382", "E0382"]), new Date(t + 1000))
    await seedAttempt(db, "u1", "ownership-1", result("compile_error", ["E0382"]), new Date(t + 2000))
    await seedAttempt(db, "u1", "ownership-2", result("compile_error", ["E0382"]), new Date(t + 3000))
  }

  it("is empty with no attempts", async () => {
    expect(await planSignals(await setup(), "u1")).toEqual([])
  })

  it("reports an error code seen 3 times on the same lesson", async () => {
    const db = await setup()
    const t = Date.now() - DAY
    await seedAttempt(db, "u1", "ownership-2", result("compile_error", ["E0382"]), new Date(t))
    await seedAttempt(db, "u1", "ownership-2", result("compile_error", ["E0382", "E0382"]), new Date(t + 1000))
    await seedAttempt(db, "u1", "ownership-1", result("compile_error", ["E0382"]), new Date(t + 2000))
    expect(await planSignals(db, "u1")).toEqual([])
    await seedAttempt(db, "u1", "ownership-2", result("compile_error", ["E0382"]), new Date(t + 3000))
    expect(await planSignals(db, "u1")).toEqual([E])
    expect(await planSignals(db, "u2")).toEqual([])
  })

  it("drops the error signal once the lesson is completed", async () => {
    const db = await setup()
    await threeErrors(db, Date.now() - DAY)
    expect(await planSignals(db, "u1")).toEqual([E])
    await completeLesson(db, "u1", "ownership-2")
    expect(await planSignals(db, "u1")).toEqual([])
  })

  it("drops the error signal once the lesson's latest attempt passed", async () => {
    const db = await setup()
    const t = Date.now() - DAY
    await threeErrors(db, t)
    await seedAttempt(db, "u1", "ownership-2", result("pass"), new Date(t + 4000))
    expect(await planSignals(db, "u1")).toEqual([])
  })

  it("drops the error signal once a repeated-error proposal was recorded after it, until it repeats again", async () => {
    const db = await setup()
    const t = Date.now() - DAY
    await threeErrors(db, t)
    await recordDeclined(db, "u1", { key: "k", diff: [], reason: "r", trigger: "learner-asked" })
    expect(await planSignals(db, "u1")).toEqual([E])
    await recordDeclined(db, "u1", { key: "k", diff: [], reason: "r", trigger: "repeated-error" })
    expect(await planSignals(db, "u1")).toEqual([])
    const later = Date.now() + 1000
    for (let i = 0; i < 3; i++) {
      await seedAttempt(db, "u1", "ownership-2", result("compile_error", ["E0382"]), new Date(later + i))
    }
    expect(await planSignals(db, "u1")).toEqual([E])
  })

  it("reports clean first-try passes on two lessons in a row", async () => {
    const db = await setup()
    const t = Date.now() - DAY
    await seedAttempt(db, "u1", "a", result("fail"), new Date(t))
    await seedAttempt(db, "u1", "a", result("pass"), new Date(t + 1000))
    await seedAttempt(db, "u1", "b", result("pass"), new Date(t + 2000))
    // a's first attempt failed: only one clean lesson so far
    expect(await planSignals(db, "u1")).toEqual([])
    await seedAttempt(db, "u1", "c", result("pass"), new Date(t + 3000))
    expect(await planSignals(db, "u1")).toEqual(['2 clean first-try passes in a row (lessons "b", "c")'])
  })

  it("does not count repeated passes on one lesson, or a lesson whose first try failed", async () => {
    const db = await setup()
    const t = Date.now() - DAY
    await seedAttempt(db, "u1", "x", result("pass"), new Date(t))
    await seedAttempt(db, "u1", "x", result("pass"), new Date(t + 1000))
    expect(await planSignals(db, "u1")).toEqual([])
    await seedAttempt(db, "u1", "y", result("fail"), new Date(t + 2000))
    await seedAttempt(db, "u1", "y", result("pass"), new Date(t + 3000))
    expect(await planSignals(db, "u1")).toEqual([])
  })
})

const fadingSignal = (id: string, pct: number) =>
  `concept "${id}" has faded to ${pct}% — suggest a review first; propose a plan change only if reviews don't bring it back`

describe("planSignals: fading concepts", () => {
  const NOW = new Date()
  const ago = (days: number) => new Date(NOW.getTime() - days * DAY)
  const [c1, ...rest] = m1.concepts.map((c) => c.id)

  async function bossBeaten(db: Awaited<ReturnType<typeof setup>>, daysAgo: number) {
    await db.insert(xpEvent).values({
      id: randomUUID(),
      userId: "u1",
      amount: 150,
      reason: "boss",
      ref: `boss:${m1.id}`,
      detail: "first-try",
      createdAt: ago(daysAgo),
    })
  }

  it("names a fading concept under 50% that a planned, not-done lesson depends on", async () => {
    const db = await setup()
    await savePlanVersion(db, "u1", makePlan(), "first", backbone)
    await bossBeaten(db, 10) // 0.5^(10/7): 37%
    const all = [c1, ...rest].map((id) => fadingSignal(id, 37))
    expect(await planSignals(db, "u1", NOW)).toEqual(all)
    await completeLesson(db, "u1", `${m1.id}-a`)
    expect(await planSignals(db, "u1", NOW)).toEqual(all.slice(1))
    await completeLesson(db, "u1", `${m1.id}-b`)
    expect(await planSignals(db, "u1", NOW)).toEqual([])
    expect(await planSignals(db, "u2", NOW)).toEqual([])
  })

  it("drops a concept's fading signal once a fading proposal was recorded after its last evidence (fix 7c)", async () => {
    const db = await setup()
    await savePlanVersion(db, "u1", makePlan(), "first", backbone)
    await bossBeaten(db, 10)
    const all = [c1, ...rest].map((id) => fadingSignal(id, 37))
    // Another trigger's proposal doesn't reset it.
    await recordDeclined(db, "u1", { key: "k", diff: [], reason: "r", trigger: "repeated-error" })
    expect(await planSignals(db, "u1", NOW)).toEqual(all)
    await recordDeclined(db, "u1", { key: "k", diff: [], reason: "r", trigger: "fading" })
    expect(await planSignals(db, "u1", NOW)).toEqual([])
    // New evidence for c1 after the proposal (a wrong review) brings its signal back.
    const later = new Date(Date.now() + 60_000)
    await db.insert(reviewEvent).values({ id: "r1", userId: "u1", conceptId: c1, correct: false, counted: true, createdAt: later })
    const signals = await planSignals(db, "u1", later)
    expect(signals).toHaveLength(1)
    expect(signals[0]).toMatch(new RegExp(`^concept "${c1}" has faded to \\d+% — suggest a review first`))
  })

  it("uses the mastery map and plan it is given instead of reading them (fix 7a)", async () => {
    const db = await setup()
    const plan = makePlan()
    // No plan saved and no evidence in the database: only the given ones can raise a signal.
    const mastery = masteryFrom([{ conceptId: c1, weight: 1, at: ago(14), kind: "exercise" }], NOW)
    expect(await planSignals(db, "u1", NOW, { plan, mastery })).toEqual([fadingSignal(c1, 25)])
    expect(await planSignals(db, "u1", NOW)).toEqual([])
  })

  it("is silent without a plan, and for a fading concept still at 50% or more", async () => {
    const db = await setup()
    await bossBeaten(db, 10)
    expect(await planSignals(db, "u1", NOW)).toEqual([])
    const db2 = await setup()
    await savePlanVersion(db2, "u1", makePlan(), "first", backbone)
    await bossBeaten(db2, 5) // 61%: fading, not under 50
    expect(await planSignals(db2, "u1", NOW)).toEqual([])
  })
})
