import { readFileSync } from "node:fs"
import { join } from "node:path"
import { MockLanguageModelV4 } from "ai/test"
import { describe, expect, it } from "vitest"
import { loadBackbone } from "../backbone"
import { createTestDb } from "../db/client"
import { planVersion, user } from "../db/schema"
import type { Plan } from "../plan"
import { createTutor } from "./agent"
import { buildSystemPrompt } from "./prompt"

const moveError = readFileSync(join(__dirname, "..", "__fixtures__", "move-error.txt"), "utf8")

const usage = {
  inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 5, text: 5, reasoning: undefined },
}

describe("createTutor", () => {
  it("runs a model tool call (explainErrorCode), then answers, with a cached system prompt", async () => {
    const db = await createTestDb()
    await db.insert(user).values({ id: "u1", name: "U", email: "u@example.com" })
    const model = new MockLanguageModelV4({
      doGenerate: [
        {
          content: [
            {
              type: "tool-call",
              toolCallId: "call-1",
              toolName: "explainErrorCode",
              input: JSON.stringify({ code: "E0382" }),
            },
          ],
          finishReason: { unified: "tool-calls", raw: undefined },
          usage,
          warnings: [],
        },
        {
          content: [{ type: "text", text: "You moved `s` into `t`. What happens to `s` after that line?" }],
          finishReason: { unified: "stop", raw: undefined },
          usage,
          warnings: [],
        },
      ],
    })
    const system = buildSystemPrompt({
      backbone: loadBackbone(),
      moduleId: "getting-started",
      plan: null,
      position: null,
      notes: [],
      recent: [],
    })
    const agent = createTutor({ db, userId: "u1", moduleId: "getting-started" }, { model, system })
    const result = await agent.generate({ prompt: moveError })

    const toolResults = result.steps.flatMap((s) => s.toolResults)
    expect(toolResults).toHaveLength(1)
    expect(toolResults[0].toolName).toBe("explainErrorCode")
    expect(toolResults[0].output).toMatchObject({ found: true, code: "E0382" })
    expect(result.text).toContain("What happens")
    expect(model.doGenerateCalls).toHaveLength(2)
    // The system prompt is sent with an Anthropic cache breakpoint.
    const [sys] = model.doGenerateCalls[0].prompt
    expect(sys.role).toBe("system")
    expect(sys.providerOptions).toMatchObject({ anthropic: { cacheControl: { type: "ephemeral" } } })
    // Gemini is asked for thought summaries, so reasoning parts stream to the chat.
    expect(model.doGenerateCalls[0].providerOptions).toMatchObject({
      google: { thinkingConfig: { includeThoughts: true } },
    })
    // The model is never offered a tool to re-type pasted output into.
    const tools = (model.doGenerateCalls[0].tools ?? []).map((t) => t.name)
    expect(tools).toContain("explainErrorCode")
    expect(tools).not.toContain("parseCargoOutput")
  })
})

function draftPlanModel(plan: Plan) {
  return new MockLanguageModelV4({
    doGenerate: [
      {
        content: [
          {
            type: "tool-call",
            toolCallId: "call-plan",
            toolName: "draftPlan",
            input: JSON.stringify({ plan, reason: "onboarding" }),
          },
        ],
        finishReason: { unified: "tool-calls", raw: undefined },
        usage,
        warnings: [],
      },
      {
        content: [{ type: "text", text: "Let me fix that plan." }],
        finishReason: { unified: "stop", raw: undefined },
        usage,
        warnings: [],
      },
    ],
  })
}

function validPlan(): Plan {
  return {
    learner: { background: "TS", goals: "Rust", hoursPerWeek: 5 },
    modules: loadBackbone().modules.map((m, i) =>
      i < 3
        ? {
            moduleId: m.id,
            detail: "lessons" as const,
            lessons: [
              {
                id: `${m.id}-1`,
                title: "L",
                goal: "g",
                concepts: m.concepts.map((c) => c.id),
                exercise: "e",
                minutes: 30,
                kind: "core" as const,
              },
            ],
          }
        : { moduleId: m.id, detail: "outline" as const, lessons: [], outline: "Later." },
    ),
  }
}

describe("draftPlan approval through the agent", () => {
  async function setup() {
    const db = await createTestDb()
    await db.insert(user).values({ id: "u1", name: "U", email: "u@example.com" })
    return db
  }

  it("asks the learner before saving a valid plan", async () => {
    const db = await setup()
    const agent = createTutor({ db, userId: "u1", moduleId: "getting-started" }, { model: draftPlanModel(validPlan()), system: "s" })
    const result = await agent.generate({ prompt: "plan me" })
    expect(result.content.some((p) => p.type === "tool-approval-request")).toBe(true)
    expect(await db.select().from(planVersion)).toHaveLength(0)
  })

  it("runs an invalid plan straight away and returns the violations to the model", async () => {
    const db = await setup()
    const plan = validPlan()
    const agent = createTutor(
      { db, userId: "u1", moduleId: "getting-started" },
      { model: draftPlanModel({ ...plan, modules: plan.modules.slice(0, -1) }), system: "s" },
    )
    const result = await agent.generate({ prompt: "plan me" })
    const [res] = result.steps.flatMap((s) => s.toolResults)
    expect(res.output).toMatchObject({ saved: false })
    expect(await db.select().from(planVersion)).toHaveLength(0)
  })
})

describe("buildSystemPrompt", () => {
  it("states the answer policy and switches to onboarding without a plan", () => {
    const text = buildSystemPrompt({
      backbone: loadBackbone(),
      moduleId: "getting-started",
      plan: null,
      position: null,
      notes: [],
      recent: [],
    })
    expect(text).toContain(
      'never give a full solution to an exercise the learner hasn\'t passed unless they type "show me the solution"',
    )
    expect(text).toContain("an experienced TypeScript/React engineer")
    expect(text).toMatch(/no plan yet/i)
    // Pasted output is parsed by the server; the model never re-types it into a tool.
    expect(text).not.toContain("parseCargoOutput")
    expect(text).toContain("the server has already parsed it")
  })

  it("includes position, notes and recent attempts", () => {
    const text = buildSystemPrompt({
      backbone: loadBackbone(),
      moduleId: "values-types",
      plan: {
        learner: { background: "a Go backend engineer", goals: "CLI tools", hoursPerWeek: 4 },
        modules: [],
      },
      position: {
        moduleId: "values-types",
        lesson: {
          id: "values-types-1",
          title: "Let and mut",
          goal: "Declare variables",
          concepts: ["variables-mutability"],
          exercise: "Fix the counter",
          minutes: 30,
          kind: "core",
        },
      },
      notes: ["confuses &str and String"],
      recent: [{ lessonId: "values-types-1", status: "compile_error", createdAt: new Date(0), codes: ["E0384"] }],
    })
    expect(text).toContain("a Go backend engineer")
    expect(text).toContain("values-types-1")
    expect(text).toContain("confuses &str and String")
    expect(text).toContain("E0384")
  })

  const lesson = {
    id: "values-types-1",
    title: "Let and mut",
    goal: "Declare variables",
    concepts: ["variables-mutability"],
    exercise: "Fix the counter",
    minutes: 30,
    kind: "core" as const,
  }
  const plan = { learner: { background: "x", goals: "y", hoursPerWeek: 4 }, modules: [] }

  it("names the thread's module and teaches the current lesson there when it belongs to it", () => {
    const backbone = loadBackbone()
    const m = backbone.modules.find((x) => x.id === "values-types")!
    const text = buildSystemPrompt({
      backbone,
      moduleId: "values-types",
      plan,
      position: { moduleId: "values-types", lesson },
      notes: [],
      recent: [],
    })
    expect(text).toContain(`This thread: module ${m.number} — ${m.title} (values-types).`)
    expect(text).toContain("The current lesson belongs to this thread's module: teach it here.")
  })

  it("in another module's thread: answers that module's topics and points to the current lesson's module", () => {
    const backbone = loadBackbone()
    const thread = backbone.modules.find((x) => x.id === "getting-started")!
    const current = backbone.modules.find((x) => x.id === "values-types")!
    const text = buildSystemPrompt({
      backbone,
      moduleId: "getting-started",
      plan,
      position: { moduleId: "values-types", lesson },
      notes: [],
      recent: [],
    })
    expect(text).toContain(`This thread: module ${thread.number} — ${thread.title} (getting-started).`)
    expect(text).toContain("The current lesson is not in this thread's module. Don't teach it here")
    expect(text).toContain(`point the learner to the module ${current.number} — ${current.title} (values-types) thread`)
  })

  it("has a Review & quiz mode: startReview, one question per concept, recordReview, no answer first", () => {
    const text = buildSystemPrompt({
      backbone: loadBackbone(),
      moduleId: "getting-started",
      plan: null,
      position: null,
      notes: [],
      recent: [],
    })
    expect(text).toMatch(/- Review & quiz:[^\n]*call startReview[^\n]*one short question per concept[^\n]*recordReview/)
    expect(text).toMatch(/- Review & quiz:[^\n]*Don't give the answer before the learner tries/)
  })

  it("Review & quiz uses the Review due line and recordReview, never recordResult; no unknowable 'one is due' (fix 7d)", () => {
    const text = buildSystemPrompt({ ...base(), moduleId: "getting-started", position: null })
    const line = text.split("\n").find((l) => l.startsWith("- Review & quiz:"))!
    expect(line).toContain('"Review due"')
    expect(line).toMatch(/recordReview, never recordResult/)
    expect(text).not.toContain("or one is due")
  })

  it('gives a "Review due: N concepts (title, …)" line, or none (fix 7a)', () => {
    const due = [
      { conceptId: "a", title: "Ownership moves", moduleId: "m", mastery: 20 },
      { conceptId: "b", title: "Slices", moduleId: "m", mastery: 0 },
    ]
    const text = buildSystemPrompt({ ...base(), moduleId: "getting-started", position: null, reviewDue: due })
    expect(text).toContain("Review due: 2 concepts (Ownership moves, Slices)")
    const many = Array.from({ length: 7 }, (_, i) => ({ conceptId: `c${i}`, title: `T${i}`, moduleId: "m", mastery: 0 }))
    expect(buildSystemPrompt({ ...base(), moduleId: "getting-started", position: null, reviewDue: many })).toContain(
      "Review due: 7 concepts (T0, T1, T2, T3, T4, …)",
    )
    expect(buildSystemPrompt({ ...base(), moduleId: "getting-started", position: null, reviewDue: [due[0]] })).toContain(
      "Review due: 1 concept (Ownership moves)",
    )
    expect(buildSystemPrompt({ ...base(), moduleId: "getting-started", position: null, reviewDue: [] })).toContain(
      "Review due: none.",
    )
  })

  it("has a Code review mode: recordCodeReview first, at most 5 points, quotes only the lines it comments on", () => {
    const text = buildSystemPrompt({
      backbone: loadBackbone(),
      moduleId: "getting-started",
      plan: null,
      position: null,
      notes: [],
      recent: [],
    })
    const line = text.split("\n").find((l) => l.startsWith("- Code review:"))
    expect(line).toBeDefined()
    expect(line).toMatch(/pastes Rust code and asks for a review[^\n]*call recordCodeReview/)
    expect(line).toContain("idiom")
    expect(line).toContain("ownership (unneeded clones)")
    expect(line).toContain("error handling (unwraps)")
    expect(line).toContain("naming")
    expect(line).toContain("clippy-style issues")
    expect(line).toContain("at most 5 points in order of importance")
    expect(line).toContain("Never paste the learner's whole code back")
    expect(line).toContain("quote only the lines you comment on")
  })

  it("records results for XP through recordResult and never promises XP itself", () => {
    const text = buildSystemPrompt({
      backbone: loadBackbone(),
      moduleId: "getting-started",
      plan: null,
      position: null,
      notes: [],
      recent: [],
    })
    expect(text).toContain("After the learner pastes passing output for an exercise, call recordResult")
    expect(text).toContain("For check questions, call it when the learner answers")
    expect(text).toContain("Never promise XP the tool didn't award")
    expect(text).toContain("the moment you show the solution, call recordResult with solutionShown true")
  })

  it("has an Exercise mode: one verified cargo exercise per lesson, std only, 3 hints, solution kept back", () => {
    const text = buildSystemPrompt({
      backbone: loadBackbone(),
      moduleId: "getting-started",
      plan: null,
      position: null,
      notes: [],
      recent: [],
    })
    expect(text).toContain("- Exercise:")
    expect(text).toContain("call createExercise")
    expect(text).toContain("std only")
    expect(text).toContain("todo!()")
    expect(text).toContain("tests/check.rs")
    expect(text).toContain("use exercise::*;")
    expect(text).toMatch(/3 hints, from gentle to near-answer/)
    expect(text).toContain("Hints come only through the revealHint tool")
    expect(text).toContain("never write a hint from memory")
    expect(text).not.toContain("Give the hints one at a time")
    expect(text).toContain('never paste the solution unless the learner types "show me the solution"')
  })

  const base = () => ({ backbone: loadBackbone(), plan, notes: [], recent: [] })

  it("has a Boss mode and gives the thread module's boss brief", () => {
    const backbone = loadBackbone()
    const m = backbone.modules.find((x) => x.id === "values-types")!
    const text = buildSystemPrompt({ ...base(), moduleId: "values-types", position: { moduleId: "values-types", lesson } })
    expect(text).toContain("- Boss:")
    expect(text).toMatch(/every lesson of this thread's module is done.*createExercise with kind boss/)
    expect(text).toContain(`Boss for this module: "${m.boss.title}". Brief: ${m.boss.brief}`)
  })

  it("Teach mode asks one or two check questions and records a right answer as a check", () => {
    const text = buildSystemPrompt({ ...base(), moduleId: "values-types", position: { moduleId: "values-types", lesson } })
    expect(text).toMatch(/- Teach:[^\n]*ask one or two check questions[^\n]*recordResult with kind check/)
  })

  it('"show me the solution": writes a fresh solution from the README and tests, then records solutionShown', () => {
    const text = buildSystemPrompt({ ...base(), moduleId: "values-types", position: null })
    expect(text).toContain("the stored solution is hidden from you")
    expect(text).toMatch(/write a fresh solution from the exercise's README and tests, then call recordResult with solutionShown true/i)
  })
})
