import { readFileSync } from "node:fs"
import { join } from "node:path"
import { eq } from "drizzle-orm"
import { describe, expect, it, vi } from "vitest"
import { loadBackbone } from "../backbone"
import { createTestDb } from "../db/client"
import { codeReview, exercise, planProposal, planVersion, reviewEvent, user, xpEvent } from "../db/schema"
import { exerciseInput, SECRET_SOLUTION } from "../__fixtures__/exercise"
import { completeLesson, getCurrentPlan, savePlanVersion, type Plan } from "../plan"
import { changeKey, diffPlans, recordDeclined } from "../plan-change"
import { pickModel, resolveModel } from "./agent"
import { draftPlanApproval, planChangeApproval, tutorTools } from "./tools"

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
  it("has no tool that takes pasted output: the route parses pastes itself", async () => {
    const { ctx } = await setup()
    expect(Object.keys(tutorTools(ctx))).not.toContain("parseCargoOutput")
  })

  it("explainErrorCode finds E0382 and reports unknown codes", async () => {
    const { ctx } = await setup()
    const tools = tutorTools(ctx)
    const found = await run(tools.explainErrorCode, { code: "E0382" })
    expect(found).toMatchObject({ found: true, code: "E0382" })
    expect(await run(tools.explainErrorCode, { code: "E9999" })).toEqual({ found: false })
  })

  it("draftPlan approval: invalid plans skip the approval card, valid ones ask", async () => {
    const { ctx } = await setup()
    const approve = draftPlanApproval(ctx, backbone)
    expect(await approve({ plan: planMissingModule(), reason: "x" })).toBeUndefined()
    expect(await approve({ plan: makePlan(), reason: "x" })).toBe("user-approval")
  })

  it("draftPlan once a plan exists: no card, and execute refuses (changes go through proposePlanChange)", async () => {
    const { db, ctx } = await setup()
    await savePlanVersion(db, "u1", makePlan(), "first plan", backbone)
    expect(await draftPlanApproval(ctx, backbone)({ plan: planWithRemedial(), reason: "x" })).toBeUndefined()
    const out = await run(tutorTools(ctx).draftPlan, { plan: planWithRemedial(), reason: "redo" })
    expect(out).toEqual({
      saved: false,
      violations: ["The learner already has a plan: use proposePlanChange to change it."],
    })
    expect(await db.select().from(planVersion)).toHaveLength(1)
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

/** makePlan plus a remedial lesson in module 1. */
function planWithRemedial(): Plan {
  const plan = makePlan()
  const m = backbone.modules[0]
  plan.modules[0].lessons.push({
    id: `${m.id}-r`,
    title: "More cargo practice",
    goal: "Use cargo without looking it up",
    concepts: [m.concepts[1].id],
    exercise: "Build and run three small projects",
    minutes: 20,
    kind: "remedial",
  })
  return plan
}

describe("proposePlanChange", () => {
  const change = (plan: Plan) => ({ plan, reason: "E0382 keeps coming up", trigger: "repeated-error" as const })

  it("approval: no plan, a broken rule or a recently declined change skip the card; a valid change asks", async () => {
    const { db, ctx } = await setup()
    const approve = planChangeApproval(ctx, backbone)
    expect(await approve(change(planWithRemedial()))).toBeUndefined()
    await savePlanVersion(db, "u1", makePlan(), "first plan", backbone)
    expect(await approve(change(planMissingModule()))).toBeUndefined()
    expect(await approve(change(makePlan()))).toBeUndefined()
    expect(await approve(change(planWithRemedial()))).toBe("user-approval")

    const diff = diffPlans(makePlan(), planWithRemedial())
    await recordDeclined(db, "u1", { key: changeKey(diff), diff, reason: "x", trigger: "repeated-error" })
    expect(await approve(change(planWithRemedial()))).toBeUndefined()
  })

  it("execute: a broken rule returns violations and saves nothing", async () => {
    const { db, ctx } = await setup()
    await savePlanVersion(db, "u1", makePlan(), "first plan", backbone)
    const out = await run(tutorTools(ctx).proposePlanChange, change(planMissingModule()))
    expect(out).toMatchObject({ saved: false })
    expect((out as { violations: string[] }).violations.length).toBeGreaterThan(0)
    expect(await db.select().from(planVersion)).toHaveLength(1)
    expect(await db.select().from(planProposal)).toHaveLength(0)
  })

  it("execute: a recently declined change is not saved", async () => {
    const { db, ctx } = await setup()
    await savePlanVersion(db, "u1", makePlan(), "first plan", backbone)
    const diff = diffPlans(makePlan(), planWithRemedial())
    await recordDeclined(db, "u1", { key: changeKey(diff), diff, reason: "x", trigger: "repeated-error" })
    const out = await run(tutorTools(ctx).proposePlanChange, change(planWithRemedial()))
    expect(out).toEqual({ saved: false, declinedRecently: true })
    expect(await db.select().from(planVersion)).toHaveLength(1)
  })

  it("execute: saves the next version and an accepted proposal", async () => {
    const { db, ctx } = await setup()
    await savePlanVersion(db, "u1", makePlan(), "first plan", backbone)
    const out = await run(tutorTools(ctx).proposePlanChange, change(planWithRemedial()))
    const diff = diffPlans(makePlan(), planWithRemedial())
    expect(out).toEqual({ saved: true, version: 2, diff })
    const current = await getCurrentPlan(db, "u1")
    expect(current?.version).toBe(2)
    expect(current?.plan).toEqual(planWithRemedial())
    const [row] = await db.select().from(planVersion).where(eq(planVersion.version, 2))
    expect(row.reason).toBe("E0382 keeps coming up")
    const proposals = await db.select().from(planProposal)
    expect(proposals).toHaveLength(1)
    expect(proposals[0]).toMatchObject({
      userId: "u1",
      status: "accepted",
      trigger: "repeated-error",
      reason: "E0382 keeps coming up",
      payload: { key: changeKey(diff), diff },
    })
  })
})

describe("pickModel", () => {
  it("uses haiku for pasted compiler output and sonnet otherwise", () => {
    expect(pickModel("error[E0382]: borrow of moved value")).toBe("anthropic/claude-haiku-5-5")
    expect(pickModel(moveError)).toBe("anthropic/claude-haiku-5-5")
    expect(pickModel("test result: FAILED. 1 passed; 2 failed")).toBe("anthropic/claude-haiku-5-5")
    expect(pickModel("what is a trait?")).toBe("anthropic/claude-sonnet-5-5")
  })
  it("uses Gemini Flash for everything when a Gemini key is set", () => {
    const env = { GOOGLE_GENERATIVE_AI_API_KEY: "test-key" }
    expect(pickModel("error[E0382]: borrow of moved value", env)).toBe("google/gemini-3.8-flash")
    expect(pickModel("what is a trait?", env)).toBe("google/gemini-3.8-flash")
  })
  it("ignores a blank Gemini key", () => {
    expect(pickModel("what is a trait?", { GOOGLE_GENERATIVE_AI_API_KEY: "  " })).toBe("anthropic/claude-sonnet-5-5")
  })
})

describe("resolveModel", () => {
  it("sends Claude ids through the gateway as strings", () => {
    expect(resolveModel("anthropic/claude-sonnet-5-5")).toBe("anthropic/claude-sonnet-5-5")
  })
  it("calls Claude directly when an Anthropic key is set", () => {
    const m = resolveModel("anthropic/claude-sonnet-5-5", { ANTHROPIC_API_KEY: "test-key" })
    expect(typeof m).toBe("object")
    expect(m).toMatchObject({ provider: expect.stringContaining("anthropic"), modelId: "claude-sonnet-5-5" })
  })
  it("ignores a blank Anthropic key", () => {
    expect(resolveModel("anthropic/claude-haiku-5-5", { ANTHROPIC_API_KEY: " " })).toBe("anthropic/claude-haiku-5-5")
  })
  it("builds a direct Google model for google/ ids", () => {
    const m = resolveModel("google/gemini-3.8-flash")
    expect(typeof m).toBe("object")
    expect(m).toMatchObject({ provider: expect.stringContaining("google"), modelId: "gemini-3.8-flash" })
  })
})

describe("createExercise", () => {
  const passing = (async () =>
    new Response(JSON.stringify({ success: true, stdout: "test result: ok. 1 passed", stderr: "" }), {
      status: 200,
    })) as unknown as typeof fetch

  it("hands a failed verification back as a problem and saves nothing", async () => {
    const { db, ctx } = await setup()
    const failing = (async () =>
      new Response(JSON.stringify({ success: false, stdout: "", stderr: "error[E0308]: mismatched types" }), {
        status: 200,
      })) as unknown as typeof fetch
    const tools = tutorTools(ctx, backbone, { fetchImpl: failing })
    const out = await run(tools.createExercise, exerciseInput({ lessonId: undefined }))
    expect(out).toMatchObject({ saved: false })
    expect((out as { problem: string }).problem).toContain("E0308")
    expect(await db.select().from(exercise)).toHaveLength(0)
  })

  it("saves a verified exercise and returns neither the solution nor the hints", async () => {
    const { db, ctx } = await setup()
    const tools = tutorTools(ctx, backbone, { fetchImpl: passing })
    const out = await run(tools.createExercise, exerciseInput({ lessonId: undefined }))
    expect(out).toMatchObject({
      saved: true,
      number: 1,
      dir: "01-ownership-moves",
      title: "Moves",
      kind: "implement",
      verification: "verified",
      files: ["Cargo.toml", "README.md", "src/lib.rs", "tests/check.rs"],
    })
    expect(out).not.toHaveProperty("solution")
    expect(out).not.toHaveProperty("hints")
    expect(JSON.stringify(out)).not.toContain("SECRET-SOLUTION")
    const rows = await db.select().from(exercise)
    expect(rows).toHaveLength(1)
    expect(rows[0].solution).toBe(SECRET_SOLUTION)
  })

  it("saves an unverified exercise when the Playground is down", async () => {
    const { ctx } = await setup()
    const down = (async () => new Response("busy", { status: 503 })) as unknown as typeof fetch
    const out = await run(tutorTools(ctx, backbone, { fetchImpl: down }).createExercise, exerciseInput({ lessonId: undefined }))
    expect(out).toMatchObject({ saved: true, verification: "unverified" })
  })

  it("stops after 2 calls in one run without calling the Playground again", async () => {
    const { db, ctx } = await setup()
    const failing = vi.fn(async () =>
      new Response(JSON.stringify({ success: false, stdout: "", stderr: "error" }), { status: 200 }),
    )
    const tools = tutorTools(ctx, backbone, { fetchImpl: failing as unknown as typeof fetch })
    await run(tools.createExercise, exerciseInput({ lessonId: undefined }))
    await run(tools.createExercise, exerciseInput({ lessonId: undefined }))
    const third = await run(tools.createExercise, exerciseInput({ lessonId: undefined }))
    expect(third).toEqual({
      saved: false,
      problem: "Too many attempts this turn; explain the exercise idea and try again next turn.",
    })
    expect(failing).toHaveBeenCalledTimes(2)
    expect(await db.select().from(exercise)).toHaveLength(0)
  })

  describe("lessonId", () => {
    it("refuses a lessonId that isn't in the learner's current plan, before the Playground", async () => {
      const { db, ctx } = await setup()
      const fetchImpl = vi.fn(passing)
      const tools = tutorTools(ctx, backbone, { fetchImpl: fetchImpl as unknown as typeof fetch })
      // No plan yet: any lessonId is unknown.
      expect(await run(tools.createExercise, exerciseInput({ lessonId: "getting-started-1" }))).toEqual({
        saved: false,
        problem: expect.stringContaining('Unknown lessonId "getting-started-1"'),
      })
      await savePlanVersion(db, "u1", makePlan(), "first plan", backbone)
      expect(await run(tools.createExercise, exerciseInput({ lessonId: "ownership-1" }))).toEqual({
        saved: false,
        problem: expect.stringContaining('Unknown lessonId "ownership-1"'),
      })
      expect(fetchImpl).not.toHaveBeenCalled()
      expect(await db.select().from(exercise)).toHaveLength(0)
    })

    it("defaults an omitted lessonId to the current lesson", async () => {
      const { db, ctx } = await setup()
      await savePlanVersion(db, "u1", makePlan(), "first plan", backbone)
      const tools = tutorTools(ctx, backbone, { fetchImpl: passing })
      expect(await run(tools.createExercise, exerciseInput({ lessonId: undefined }))).toMatchObject({ saved: true })
      const [row] = await db.select().from(exercise)
      expect(row.lessonId).toBe("getting-started-1")
    })

    it("keeps a lessonId from the plan, and saves null without a plan", async () => {
      const { db, ctx } = await setup()
      const tools = tutorTools(ctx, backbone, { fetchImpl: passing })
      expect(await run(tools.createExercise, exerciseInput({ lessonId: undefined }))).toMatchObject({ saved: true })
      await savePlanVersion(db, "u1", makePlan(), "first plan", backbone)
      const later = tutorTools(ctx, backbone, { fetchImpl: passing })
      const second = backbone.modules[1].id + "-1"
      expect(await run(later.createExercise, exerciseInput({ lessonId: second }))).toMatchObject({ saved: true })
      const rows = await db.select().from(exercise).orderBy(exercise.number)
      expect(rows.map((r) => r.lessonId)).toEqual([null, second])
    })
  })

  describe("boss", () => {
    const moduleLesson = "getting-started-1"

    it("is refused until every lesson of the thread's module is done", async () => {
      const { db, ctx } = await setup()
      await savePlanVersion(db, "u1", makePlan(), "first plan", backbone)
      const fetchImpl = vi.fn(passing)
      const tools = tutorTools(ctx, backbone, { fetchImpl: fetchImpl as unknown as typeof fetch })
      expect(await run(tools.createExercise, exerciseInput({ lessonId: undefined, kind: "boss" }))).toEqual({
        saved: false,
        problem: "Boss unlocks when the module's lessons are done.",
      })
      expect(fetchImpl).not.toHaveBeenCalled()
      expect(await db.select().from(exercise)).toHaveLength(0)
    })

    it("is refused without a plan, or in a module with no lessons yet", async () => {
      const { db, ctx } = await setup()
      const boss = exerciseInput({ lessonId: undefined, kind: "boss" })
      expect(await run(tutorTools(ctx, backbone, { fetchImpl: passing }).createExercise, boss)).toMatchObject({
        saved: false,
        problem: "Boss unlocks when the module's lessons are done.",
      })
      await savePlanVersion(db, "u1", makePlan(), "first plan", backbone)
      const outline = { ...ctx, moduleId: backbone.modules[5].id }
      expect(await run(tutorTools(outline, backbone, { fetchImpl: passing }).createExercise, boss)).toMatchObject({
        saved: false,
        problem: "Boss unlocks when the module's lessons are done.",
      })
    })

    it("is created once the module's lessons are done, tagged with the module", async () => {
      const { db, ctx } = await setup()
      await savePlanVersion(db, "u1", makePlan(), "first plan", backbone)
      await completeLesson(db, "u1", moduleLesson)
      const tools = tutorTools(ctx, backbone, { fetchImpl: passing })
      expect(await run(tools.createExercise, exerciseInput({ lessonId: undefined, kind: "boss" }))).toMatchObject({
        saved: true,
        kind: "boss",
      })
      const [row] = await db.select().from(exercise)
      expect(row.moduleId).toBe("getting-started")
    })
  })

  it("tags every exercise with the thread's module", async () => {
    const { db, ctx } = await setup()
    await run(tutorTools(ctx, backbone, { fetchImpl: passing }).createExercise, exerciseInput({ lessonId: undefined }))
    expect((await db.select().from(exercise))[0].moduleId).toBe("getting-started")
  })

  it("is not gated by an approval", () => {
    const tools = tutorTools({ db: undefined as never, userId: "u1", moduleId: "getting-started" }, backbone)
    expect(tools.createExercise).toBeDefined()
    expect((tools.createExercise as { needsApproval?: unknown }).needsApproval).toBeUndefined()
  })
})

describe("review tools", () => {
  const NOW = new Date("2026-12-06T12:00:00Z")
  const m1 = backbone.modules[0]

  it("startReview says nothing is due without evidence; lists fading concepts lowest first", async () => {
    const { db, ctx } = await setup()
    const tools = tutorTools(ctx, backbone, { now: () => NOW })
    expect(await run(tools.startReview, {})).toEqual({ concepts: [], message: "Nothing is due for review." })
    await db.insert(xpEvent).values({
      id: "x1",
      userId: "u1",
      amount: 150,
      reason: "boss",
      ref: `boss:${m1.id}`,
      detail: "first-try",
      createdAt: new Date(NOW.getTime() - 14 * 86_400_000),
    })
    const out = (await run(tools.startReview, {})) as { concepts: { conceptId: string; mastery: number }[] }
    expect(out.concepts).toHaveLength(4)
    expect(out.concepts[0]).toEqual({ conceptId: m1.concepts[0].id, title: m1.concepts[0].title, moduleId: m1.id, mastery: 25 })
    expect(out).not.toHaveProperty("message")
  })

  it("recordReview stores the review and reports counted and mastery; refuses unknown concepts", async () => {
    const { db, ctx } = await setup()
    const tools = tutorTools(ctx, backbone, { now: () => NOW })
    const conceptId = m1.concepts[0].id
    expect(await run(tools.recordReview, { conceptId, correct: true })).toEqual({ counted: true, mastery: 60 })
    expect(await run(tools.recordReview, { conceptId, correct: true })).toEqual({ counted: false, mastery: 60 })
    expect(await db.select().from(reviewEvent)).toHaveLength(2)
    expect(await run(tools.recordReview, { conceptId: "nope", correct: true })).toHaveProperty("error")
  })
})

describe("recordCodeReview", () => {
  it("returns the analysis without echoing the code, and stores the counts", async () => {
    const { db, ctx } = await setup()
    const tools = tutorTools(ctx, backbone)
    const code = "fn unique_marker() {\n    let y = x.clone();\n    y.unwrap();\n}\n"
    const out = await run(tools.recordCodeReview, { code })
    expect(out).toEqual({ clones: 1, unwraps: 1, lines: 4 })
    expect(JSON.stringify(out)).not.toContain("unique_marker")
    expect(await db.select().from(codeReview)).toHaveLength(1)
  })

  it("refuses another user's exercise and code over 20,000 characters with an error", async () => {
    const { db, ctx } = await setup()
    await db.insert(user).values({ id: "u2", name: "V", email: "v@example.com" })
    const tools = tutorTools({ ...ctx, userId: "u2" }, backbone)
    await db.insert(exercise).values({
      id: "e1",
      userId: "u1",
      moduleId: "ownership-borrowing",
      slug: "moves",
      title: "Moves",
      kind: "fix",
      number: 1,
      files: {},
      solution: "s",
      hints: [],
      verification: "verified",
    })
    expect(await run(tools.recordCodeReview, { exerciseId: "e1", code: "fn f() {}" })).toEqual({ error: "Exercise not found." })
    expect(await run(tools.recordCodeReview, { code: "a".repeat(20_001) })).toEqual({
      error: "Paste at most 20,000 characters for a review.",
    })
    expect(await db.select().from(codeReview)).toHaveLength(0)
  })

  it("its input schema caps code at 20,000 characters", async () => {
    const { ctx } = await setup()
    const schema = tutorTools(ctx, backbone).recordCodeReview.inputSchema as unknown as {
      safeParse: (v: unknown) => { success: boolean }
    }
    expect(schema.safeParse({ code: "a".repeat(20_000) }).success).toBe(true)
    expect(schema.safeParse({ code: "a".repeat(20_001) }).success).toBe(false)
  })
})
