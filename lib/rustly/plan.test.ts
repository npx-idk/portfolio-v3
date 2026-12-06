import { describe, expect, it } from "vitest"
import { loadBackbone } from "./backbone"
import { createTestDb } from "./db/client"
import { planVersion, user } from "./db/schema"
import {
  completeLesson,
  currentPosition,
  getCurrentPlan,
  listPlanVersions,
  savePlanVersion,
  validatePlan,
  type Lesson,
  type Plan,
} from "./plan"

const backbone = loadBackbone()

function lesson(id: string, concepts: string[]): Lesson {
  return {
    id,
    title: `Lesson ${id}`,
    goal: "Learn it",
    concepts,
    exercise: "Write a small program",
    minutes: 30,
    kind: "core",
  }
}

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

describe("validatePlan", () => {
  it("accepts a valid plan", () => {
    expect(validatePlan(makePlan(), backbone)).toEqual([])
  })

  it("reports a missing module by id", () => {
    const plan = makePlan()
    plan.modules = plan.modules.filter((m) => m.moduleId !== "ownership-borrowing")
    expect(validatePlan(plan, backbone).join("\n")).toContain("ownership-borrowing")
  })

  it("reports modules out of backbone order", () => {
    const plan = makePlan()
    ;[plan.modules[3], plan.modules[4]] = [plan.modules[4], plan.modules[3]]
    expect(validatePlan(plan, backbone).join("\n")).toContain("order")
  })

  it("reports an uncovered required concept by name", () => {
    const plan = makePlan()
    const m = backbone.modules[0]
    plan.modules[0].lessons = [lesson("x", m.concepts.slice(1).map((c) => c.id))]
    expect(validatePlan(plan, backbone).join("\n")).toContain(m.concepts[0].id)
  })

  it("reports an unknown concept", () => {
    const plan = makePlan()
    plan.modules[0].lessons[0].concepts.push("not-a-concept")
    expect(validatePlan(plan, backbone).join("\n")).toContain("unknown concept")
  })

  it("requires modules 1-3 to be detailed lessons", () => {
    const plan = makePlan()
    plan.modules[1] = { moduleId: plan.modules[1].moduleId, detail: "outline", lessons: [], outline: "x" }
    expect(validatePlan(plan, backbone).length).toBeGreaterThan(0)
    const empty = makePlan()
    empty.modules[2].lessons = []
    expect(validatePlan(empty, backbone).length).toBeGreaterThan(0)
  })

  it("requires an outline for outline modules", () => {
    const plan = makePlan()
    plan.modules[5].outline = " "
    expect(validatePlan(plan, backbone).join("\n")).toContain("outline")
  })

  it("rejects duplicate lesson ids", () => {
    const plan = makePlan()
    plan.modules[1].lessons[0].id = plan.modules[0].lessons[0].id
    expect(validatePlan(plan, backbone).join("\n")).toContain("unique")
  })

  it("reports shape problems as messages", () => {
    const bad = { learner: {}, modules: "no" } as unknown as Plan
    expect(validatePlan(bad, backbone).length).toBeGreaterThan(0)
  })
})

async function setup() {
  const db = await createTestDb()
  await db.insert(user).values({ id: "u1", name: "T", email: "t@example.com" })
  return db
}

describe("plan versions", () => {
  it("saves versions 1 and 2 and returns the latest", async () => {
    const db = await setup()
    expect(await getCurrentPlan(db, "u1")).toBeNull()
    expect(await savePlanVersion(db, "u1", makePlan(), "first")).toBe(1)
    const second = makePlan()
    second.learner.goals = "Changed"
    expect(await savePlanVersion(db, "u1", second, "second")).toBe(2)
    const cur = await getCurrentPlan(db, "u1")
    expect(cur?.version).toBe(2)
    expect(cur?.plan.learner.goals).toBe("Changed")
  })

  it("a later version may keep modules 1-3 as outlines; the first may not", async () => {
    const db = await setup()
    const outlined = makePlan()
    outlined.modules[2] = { moduleId: outlined.modules[2].moduleId, detail: "outline", lessons: [], outline: "x" }
    await expect(savePlanVersion(db, "u1", outlined, "first")).rejects.toThrow(/first plan/)
    await savePlanVersion(db, "u1", makePlan(), "first")
    expect(await savePlanVersion(db, "u1", outlined, "second")).toBe(2)
  })

  it("lists the user's versions newest first", async () => {
    const db = await setup()
    await db.insert(user).values({ id: "u2", name: "V", email: "v@example.com" })
    await savePlanVersion(db, "u1", makePlan(), "first")
    await savePlanVersion(db, "u1", makePlan(), "second")
    await savePlanVersion(db, "u2", makePlan(), "other user")
    const versions = await listPlanVersions(db, "u1")
    expect(versions.map((v) => [v.version, v.reason])).toEqual([
      [2, "second"],
      [1, "first"],
    ])
    expect(versions[0].createdAt).toBeInstanceOf(Date)
    expect(versions[0].plan.modules).toHaveLength(backbone.modules.length)
  })

  it("throws on an invalid plan and writes nothing", async () => {
    const db = await setup()
    const plan = makePlan()
    plan.modules.pop()
    await expect(savePlanVersion(db, "u1", plan, "bad")).rejects.toThrow(/Invalid plan/)
    expect(await db.select().from(planVersion)).toHaveLength(0)
  })
})

describe("currentPosition", () => {
  it("is null without a plan", async () => {
    const db = await setup()
    expect(await currentPosition(db, "u1")).toBeNull()
  })

  it("walks lessons in plan order until all are done", async () => {
    const db = await setup()
    const plan = makePlan()
    await savePlanVersion(db, "u1", plan, "first")
    const ids = plan.modules.flatMap((m) => m.lessons.map((l) => l.id))
    for (const id of ids) {
      const pos = await currentPosition(db, "u1")
      expect(pos?.lesson.id).toBe(id)
      await completeLesson(db, "u1", id)
    }
    expect(await currentPosition(db, "u1")).toBeNull()
    await completeLesson(db, "u1", ids[0]) // idempotent
  })

  it("reports the module of the current lesson", async () => {
    const db = await setup()
    await savePlanVersion(db, "u1", makePlan(), "first")
    expect((await currentPosition(db, "u1"))?.moduleId).toBe(backbone.modules[0].id)
  })
})
