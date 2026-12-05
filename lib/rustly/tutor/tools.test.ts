import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { loadBackbone } from "../backbone"
import { createTestDb } from "../db/client"
import { planVersion, user } from "../db/schema"
import { savePlanVersion, type Plan } from "../plan"
import { recentAttempts } from "../store"
import { pickModel } from "./agent"
import { draftPlanApproval, tutorTools } from "./tools"

const backbone = loadBackbone()
const moveError = readFileSync(join(__dirname, "..", "__fixtures__", "move-error.txt"), "utf8")

/** Calls a tool's execute with minimal execution options. */
async function run<I, O>(
  t: { execute?: (input: I, options: never) => O | PromiseLike<O> | AsyncIterable<O> },
  input: I,
): Promise<O> {
  return (await t.execute!(input, { toolCallId: "call-1", messages: [] } as never)) as O
}

async function setup() {
  const db = await createTestDb()
  await db.insert(user).values({ id: "u1", name: "U", email: "u@example.com" })
  return { db, ctx: { db, userId: "u1", moduleId: "getting-started" } }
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
              {
                id: `${m.id}-1`,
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

function planMissingModule(): Plan {
  const plan = makePlan()
  return { ...plan, modules: plan.modules.slice(0, -1) }
}

describe("tutor tools", () => {
  it("parseCargoOutput saves an attempt against the current lesson and returns the result", async () => {
    const { db, ctx } = await setup()
    await savePlanVersion(db, "u1", makePlan(), "first plan", backbone)
    const result = await run(tutorTools(ctx).parseCargoOutput, { text: moveError })
    expect(result.status).toBe("compile_error")
    expect(result.diagnostics.length).toBeLessThanOrEqual(5)
    const [saved] = await recentAttempts(db, "u1")
    expect(saved.status).toBe("compile_error")
    expect(saved.lessonId).toBe("getting-started-1")
    expect(saved.codes).toEqual(["E0382"])
  })

  it("parseCargoOutput caps diagnostics at 5", async () => {
    const { ctx } = await setup()
    const many = Array.from(
      { length: 8 },
      (_, i) => `warning: unused variable: \`x${i}\`\n --> src/main.rs:${i + 1}:9\n`,
    ).join("\n")
    const result = await run(tutorTools(ctx).parseCargoOutput, { text: many })
    expect(result.diagnostics).toHaveLength(5)
  })

  it("explainErrorCode finds E0382 and reports unknown codes", async () => {
    const { ctx } = await setup()
    const tools = tutorTools(ctx)
    const found = await run(tools.explainErrorCode, { code: "E0382" })
    expect(found).toMatchObject({ found: true, code: "E0382" })
    expect(await run(tools.explainErrorCode, { code: "E9999" })).toEqual({ found: false })
  })

  it("draftPlan approval: invalid plans skip the approval card, valid ones ask", async () => {
    const approve = draftPlanApproval(backbone)
    expect(await approve({ plan: planMissingModule(), reason: "x" })).toBeUndefined()
    expect(await approve({ plan: makePlan(), reason: "x" })).toBe("user-approval")
  })

  it("draftPlan execute: invalid plan returns violations and saves nothing", async () => {
    const { db, ctx } = await setup()
    const out = await run(tutorTools(ctx).draftPlan, { plan: planMissingModule(), reason: "onboarding" })
    expect(out.saved).toBe(false)
    expect(out.saved === false && out.violations.length).toBeGreaterThan(0)
    expect(await db.select().from(planVersion)).toHaveLength(0)
  })

  it("draftPlan execute: valid plan is saved as version 1", async () => {
    const { db, ctx } = await setup()
    const out = await run(tutorTools(ctx).draftPlan, { plan: makePlan(), reason: "onboarding" })
    expect(out).toEqual({ saved: true, version: 1 })
    expect(await db.select().from(planVersion)).toHaveLength(1)
  })

  it("completeLesson refuses a lesson not in the plan, without throwing", async () => {
    const { db, ctx } = await setup()
    const tools = tutorTools(ctx)
    const noPlan = await run(tools.completeLesson, { lessonId: "nope", evidence: "passed" })
    expect(noPlan).toMatchObject({ ok: false })
    await savePlanVersion(db, "u1", makePlan(), "first plan", backbone)
    const missing = await run(tools.completeLesson, { lessonId: "nope", evidence: "passed" })
    expect(missing).toMatchObject({ ok: false })
  })

  it("completeLesson marks a plan lesson done and returns the next position", async () => {
    const { db, ctx } = await setup()
    await savePlanVersion(db, "u1", makePlan(), "first plan", backbone)
    const out = await run(tutorTools(ctx).completeLesson, {
      lessonId: "getting-started-1",
      evidence: "tests 3/3",
    })
    expect(out).toMatchObject({ ok: true, next: { moduleId: "values-types", lessonId: "values-types-1" } })
  })

  it("searchCurriculum returns corpus hits plus matching plan lessons", async () => {
    const { db, ctx } = await setup()
    await savePlanVersion(db, "u1", makePlan(), "first plan", backbone)
    const out = await run(tutorTools(ctx).searchCurriculum, { query: "ownership moves" })
    expect(out.corpus.length).toBeGreaterThan(0)
    expect(Array.isArray(out.lessons)).toBe(true)
    const lessons = await run(tutorTools(ctx).searchCurriculum, { query: "control flow" })
    expect(lessons.lessons.map((l) => l.id)).toContain("control-flow-functions-1")
  })

  it("notes and progress tools read and write the learner's own rows", async () => {
    const { ctx } = await setup()
    const tools = tutorTools(ctx)
    expect(await run(tools.saveLearnerNote, { text: "confuses &str and String" })).toMatchObject({ ok: true })
    expect(await run(tools.saveLearnerNote, { text: "   " })).toMatchObject({ ok: false })
    expect(await run(tools.getLearnerNotes, {})).toEqual({ notes: ["confuses &str and String"] })
    expect(await run(tools.getProgress, {})).toMatchObject({ position: null, lessonsDone: 0 })
  })
})

describe("pickModel", () => {
  it("uses haiku for pasted compiler output and sonnet otherwise", () => {
    expect(pickModel("error[E0382]: borrow of moved value")).toBe("anthropic/claude-haiku-5-5")
    expect(pickModel(moveError)).toBe("anthropic/claude-haiku-5-5")
    expect(pickModel("test result: FAILED. 1 passed; 2 failed")).toBe("anthropic/claude-haiku-5-5")
    expect(pickModel("what is a trait?")).toBe("anthropic/claude-sonnet-5-5")
  })
})
