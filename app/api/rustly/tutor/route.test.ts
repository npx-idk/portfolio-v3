import { readFileSync } from "node:fs"
import { join } from "node:path"
import { simulateReadableStream, type UIMessage } from "ai"
import { MockLanguageModelV4 } from "ai/test"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { loadBackbone } from "@/lib/rustly/backbone"
import { createTestDb, type Db } from "@/lib/rustly/db/client"
import { attempt, chatMessage, exercise, planProposal, planVersion, user, xpEvent } from "@/lib/rustly/db/schema"
import { exerciseInput, SECRET_HINTS, SECRET_SOLUTION } from "@/lib/rustly/__fixtures__/exercise"
import { savePlanVersion, type Plan } from "@/lib/rustly/plan"
import { CAP_MESSAGE, recordSpend, spentToday } from "@/lib/rustly/spend"
import { getOrCreateThread, loadMessages, recentAttempts, saveMessages } from "@/lib/rustly/store"

const state = vi.hoisted(() => ({
  db: undefined as unknown as Db,
  signedIn: true,
  model: undefined as unknown,
  failCreate: false,
  planReads: 0,
}))

// Counts current-plan reads (the route should read it once per turn).
vi.mock("@/lib/rustly/plan", async (importOriginal) => {
  const mod = await importOriginal<typeof import("@/lib/rustly/plan")>()
  return {
    ...mod,
    getCurrentPlan: (...args: Parameters<typeof mod.getCurrentPlan>) => {
      state.planReads += 1
      return mod.getCurrentPlan(...args)
    },
  }
})

vi.mock("@/lib/rustly/auth", () => ({
  getUser: async () => (state.signedIn ? { id: "u1", email: "u@example.com", name: "U" } : null),
}))

vi.mock("@/lib/rustly/db/client", async (importOriginal) => {
  const mod = await importOriginal<typeof import("@/lib/rustly/db/client")>()
  return { ...mod, getDb: async () => state.db }
})

vi.mock("@/lib/rustly/tutor/agent", async (importOriginal) => {
  const mod = await importOriginal<typeof import("@/lib/rustly/tutor/agent")>()
  return {
    ...mod,
    createTutor: (ctx: Parameters<typeof mod.createTutor>[0], opts: Parameters<typeof mod.createTutor>[1]) => {
      if (state.failCreate) throw new Error("boom")
      return mod.createTutor(ctx, { ...opts, model: state.model as MockLanguageModelV4 })
    },
  }
})

const { POST, maxDuration } = await import("./route")

function streamingModel(chunkDelayInMs?: number) {
  return new MockLanguageModelV4({
    doStream: async () => ({
      stream: simulateReadableStream({
        chunkDelayInMs,
        chunks: [
          { type: "text-start", id: "t1" },
          { type: "text-delta", id: "t1", delta: "A trait is like an interface." },
          { type: "text-end", id: "t1" },
          {
            type: "finish",
            finishReason: { unified: "stop", raw: undefined },
            usage: {
              inputTokens: { total: 1000, noCache: 1000, cacheRead: undefined, cacheWrite: undefined },
              outputTokens: { total: 100, text: 100, reasoning: undefined },
            },
            providerMetadata: { gateway: { cost: "0.0123" } },
          },
        ],
      }),
    }),
  })
}

const userMessage = (text: string, id = "m1"): UIMessage => ({
  id,
  role: "user",
  parts: [{ type: "text", text }],
})

const assistantMessage = (text: string, id: string): UIMessage => ({
  id,
  role: "assistant",
  parts: [{ type: "text", text }],
})

const fixture = (name: string) => readFileSync(join(process.cwd(), "lib", "rustly", "__fixtures__", name), "utf8")

function post(body: unknown) {
  return POST(
    new Request("http://localhost/api/rustly/tutor", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  )
}

beforeEach(async () => {
  state.db = await createTestDb()
  await state.db.insert(user).values({ id: "u1", name: "U", email: "u@example.com" })
  state.signedIn = true
  state.model = streamingModel()
  state.failCreate = false
})

afterEach(() => {
  vi.unstubAllEnvs()
})

async function thread() {
  return getOrCreateThread(state.db, "u1", "getting-started")
}

async function stored() {
  return loadMessages(state.db, "u1", (await thread()).id)
}

async function seed(messages: UIMessage[]) {
  await saveMessages(state.db, "u1", (await thread()).id, messages)
}

/** The text of each message the model was sent (system prompt excluded). */
function promptTexts(model: MockLanguageModelV4, call = 0): { role: string; text: string }[] {
  return model.doStreamCalls[call].prompt
    .filter((m) => m.role !== "system")
    .map((m) => ({
      role: m.role,
      text: Array.isArray(m.content) ? m.content.map((p) => (p.type === "text" ? p.text : "")).join("") : "",
    }))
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

/** An assistant message holding a draftPlan call waiting for the plan card. */
function planRequest(id = "a1"): UIMessage {
  return {
    id,
    role: "assistant",
    parts: [
      { type: "step-start" },
      {
        type: "tool-draftPlan",
        toolCallId: "call-plan",
        state: "approval-requested",
        input: { plan: validPlan(), reason: "onboarding" },
        approval: { id: "approval-1" },
      },
    ],
  } as UIMessage
}

function planAnswered(approved: boolean, id = "a1"): UIMessage {
  const m = planRequest(id)
  const part = m.parts[1] as Extract<UIMessage["parts"][number], { type: `tool-${string}` }>
  return {
    ...m,
    parts: [m.parts[0], { ...part, state: "approval-responded", approval: { id: "approval-1", approved } } as typeof part],
  }
}

/** validPlan plus a remedial lesson in module 1. */
function changedPlan(): Plan {
  const plan = validPlan()
  const m = loadBackbone().modules[0]
  plan.modules[0].lessons.push({
    id: `${m.id}-r`,
    title: "More practice",
    goal: "g",
    concepts: [m.concepts[0].id],
    exercise: "e",
    minutes: 15,
    kind: "remedial",
  })
  return plan
}

/** An assistant message holding a proposePlanChange call waiting for its card. */
function changeRequest(id = "a1"): UIMessage {
  return {
    id,
    role: "assistant",
    parts: [
      { type: "step-start" },
      {
        type: "tool-proposePlanChange",
        toolCallId: "call-change",
        state: "approval-requested",
        input: { plan: changedPlan(), reason: "more practice", trigger: "repeated-error" },
        approval: { id: "approval-change" },
      },
    ],
  } as UIMessage
}

function changeAnswered(approved: boolean, id = "a1"): UIMessage {
  const m = changeRequest(id)
  const part = m.parts[1] as Extract<UIMessage["parts"][number], { type: `tool-${string}` }>
  return {
    ...m,
    parts: [
      m.parts[0],
      {
        ...part,
        state: "approval-responded",
        approval: { id: "approval-change", approved, reason: approved ? undefined : "keep" },
      } as typeof part,
    ],
  }
}

/** A streaming model that waits for `open()` before it answers. */
function gatedModel(text: string) {
  let open!: () => void
  const gate = new Promise<void>((resolve) => (open = resolve))
  const model = new MockLanguageModelV4({
    doStream: async () => {
      await gate
      return {
        stream: simulateReadableStream({
          chunks: [
            { type: "text-start", id: "t1" },
            { type: "text-delta", id: "t1", delta: text },
            { type: "text-end", id: "t1" },
            {
              type: "finish",
              finishReason: { unified: "stop", raw: undefined },
              usage: {
                inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined },
                outputTokens: { total: 5, text: 5, reasoning: undefined },
              },
            },
          ],
        }),
      }
    },
  })
  return { model, open }
}

describe("POST /api/rustly/tutor", () => {
  it("returns 401 when signed out", async () => {
    state.signedIn = false
    const res = await post({ moduleId: "getting-started", message: userMessage("hi") })
    expect(res.status).toBe(401)
  })

  it("returns 401 and writes nothing for a guest cookie", async () => {
    state.signedIn = false
    const res = await POST(
      new Request("http://localhost/api/rustly/tutor", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: "rustly_guest=1" },
        body: JSON.stringify({ moduleId: "getting-started", message: userMessage("hi") }),
      }),
    )
    expect(res.status).toBe(401)
    expect(await state.db.select().from(chatMessage)).toHaveLength(0)
  })

  it("returns 400 for an unknown module", async () => {
    const res = await post({ moduleId: "nope", message: userMessage("hi") })
    expect(res.status).toBe(400)
  })

  it("returns 400 for a message that is not a UI message", async () => {
    const res = await post({ moduleId: "getting-started", message: { role: "user", text: "hi" } })
    expect(res.status).toBe(400)
  })

  it("over the cap: replies with the cap message, saves it, and never calls the model", async () => {
    await recordSpend(state.db, "u1", "anthropic/claude-sonnet-5-5", 5)
    const res = await post({ moduleId: "getting-started", message: userMessage("what is a trait?") })
    expect(res.status).toBe(200)
    const text = await res.text()
    const cap = CAP_MESSAGE(1)
    expect(text).toContain(JSON.stringify(cap).slice(1, -1))
    const model = state.model as MockLanguageModelV4
    expect(model.doStreamCalls).toHaveLength(0)
    expect(model.doGenerateCalls).toHaveLength(0)

    const thread = await getOrCreateThread(state.db, "u1", "getting-started")
    const saved = await loadMessages(state.db, "u1", thread.id)
    expect(saved.map((m) => m.role)).toEqual(["user", "assistant"])
    expect(saved[1].parts).toEqual([{ type: "text", text: cap }])
  })

  it("streams the tutor's reply, saves the thread and records spend from gateway cost", async () => {
    const res = await post({ moduleId: "getting-started", message: userMessage("what is a trait?") })
    expect(res.status).toBe(200)
    const text = await res.text()
    expect(text).toContain("A trait is like an interface.")

    const thread = await getOrCreateThread(state.db, "u1", "getting-started")
    await vi.waitFor(async () => {
      const saved = await loadMessages(state.db, "u1", thread.id)
      expect(saved.map((m) => m.role)).toEqual(["user", "assistant"])
    })
    await vi.waitFor(async () => {
      expect(await spentToday(state.db, "u1")).toBeCloseTo(0.0123, 6)
    })
  })

  it("finishes the run on the server when the client disconnects mid-reply", async () => {
    state.model = streamingModel(30)
    const res = await post({ moduleId: "getting-started", message: userMessage("what is a trait?") })
    const reader = res.body!.getReader()
    await reader.read()
    await reader.cancel()

    const thread = await getOrCreateThread(state.db, "u1", "getting-started")
    await vi.waitFor(
      async () => {
        const saved = await loadMessages(state.db, "u1", thread.id)
        expect(saved.map((m) => m.role)).toEqual(["user", "assistant"])
        expect(saved[1].parts).toContainEqual(
          expect.objectContaining({ type: "text", text: "A trait is like an interface." }),
        )
        expect(await spentToday(state.db, "u1")).toBeCloseTo(0.0123, 6)
      },
      { timeout: 3000, interval: 50 },
    )
  })

  it("an empty model reply is not saved, and spend is still recorded", async () => {
    state.model = new MockLanguageModelV4({
      doStream: async () => ({
        stream: simulateReadableStream({
          chunks: [
            { type: "text-start", id: "t1" },
            { type: "text-end", id: "t1" },
            {
              type: "finish",
              finishReason: { unified: "stop", raw: undefined },
              usage: {
                inputTokens: { total: 1000, noCache: 1000, cacheRead: undefined, cacheWrite: undefined },
                outputTokens: { total: 4, text: 4, reasoning: undefined },
              },
              providerMetadata: { gateway: { cost: "0.001" } },
            },
          ],
        }),
      }),
    })
    const res = await post({ moduleId: "getting-started", message: userMessage("hey") })
    await res.text()
    await vi.waitFor(async () => expect(await spentToday(state.db, "u1")).toBeCloseTo(0.001, 6), {
      timeout: 3000,
      interval: 50,
    })
    expect((await stored()).map((m) => m.role)).toEqual(["user"])
  })

  it("an empty reply left in an older thread is dropped from the history", async () => {
    await seed([userMessage("hey", "m0"), assistantMessage("", "a0")])
    const res = await post({ moduleId: "getting-started", message: userMessage("hello again", "m1") })
    await res.text()
    await vi.waitFor(
      async () => expect((await stored()).map((m) => m.id).filter((id) => id !== "m0" && id !== "m1")).toHaveLength(1),
      { timeout: 3000, interval: 50 },
    )
    expect((await stored()).some((m) => m.id === "a0")).toBe(false)
  })

  it("a refused model call streams the provider's reason", async () => {
    state.model = new MockLanguageModelV4({
      doStream: async () => {
        throw Object.assign(new Error("Free tier users do not have access to this model."), { statusCode: 403 })
      },
    })
    const res = await post({ moduleId: "getting-started", message: userMessage("hey") })
    expect(await res.text()).toContain("The AI provider refused the request: Free tier users")
  })

  it("caps a long plain message at 30k head + 10k tail, keeping its end", async () => {
    const long = "a".repeat(30_000) + "b".repeat(20_000) + "THE END"
    const res = await post({ moduleId: "getting-started", message: userMessage(long) })
    expect(res.status).toBe(200)
    await res.text()
    const [sent] = promptTexts(state.model as MockLanguageModelV4)
    expect(sent.text.length).toBeLessThan(40_100)
    expect(sent.text.startsWith("a".repeat(30_000))).toBe(true)
    expect(sent.text.endsWith("THE END")).toBe(true)
  })

  it("server-owned history: one new message from a stale client is appended, nothing is deleted", async () => {
    // Laptop B has already had this conversation.
    await seed([
      userMessage("what is ownership?", "b1"),
      assistantMessage("Each value has one owner.", "b2"),
      userMessage("and borrowing?", "b3"),
      assistantMessage("A borrow is a reference.", "b4"),
    ])
    // Laptop A only knows its own new message.
    const res = await post({ moduleId: "getting-started", message: userMessage("what is a trait?", "a1") })
    expect(res.status).toBe(200)
    await res.text()

    // The model saw the server's full thread.
    expect(promptTexts(state.model as MockLanguageModelV4).map((m) => m.text)).toEqual([
      "what is ownership?",
      "Each value has one owner.",
      "and borrowing?",
      "A borrow is a reference.",
      "what is a trait?",
    ])
    await vi.waitFor(async () => {
      const ids = (await stored()).map((m) => m.id)
      expect(ids.slice(0, 5)).toEqual(["b1", "b2", "b3", "b4", "a1"])
      expect(ids).toHaveLength(6) // plus the reply
    })
  })

  it("refuses a resend of an older message (client behind) with 409 and changes nothing", async () => {
    await seed([userMessage("hi", "b1"), assistantMessage("Hello.", "b2")])
    const res = await post({ moduleId: "getting-started", message: userMessage("hi, edited", "b1") })
    expect(res.status).toBe(409)
    expect((await res.json()).error).toMatch(/Reload the page/)
    expect((state.model as MockLanguageModelV4).doStreamCalls).toHaveLength(0)
    expect((await stored()).map((m) => m.id)).toEqual(["b1", "b2"])
  })

  it("a 300 KB paste: parsed on the server, attempt saved, the model gets the parse and the summary line", async () => {
    const noise = "   Compiling noise v0.1.0 (/tmp/noise)\n".repeat(8_000)
    const output = `${noise}${fixture("tests-mixed.txt")}`
    expect(output.length).toBeGreaterThan(300_000)
    const summary = output.split("\n").find((l) => l.startsWith("test result:"))!
    const text = `why do these fail?\n\n\`\`\`text\n${output}\n\`\`\``

    const res = await post({ moduleId: "getting-started", message: userMessage(text) })
    expect(res.status).toBe(200)
    const body = await res.text()

    const model = state.model as MockLanguageModelV4
    const [sent] = promptTexts(model)
    expect(sent.text).toContain("why do these fail?")
    expect(sent.text).toContain(summary)
    expect(sent.text).toContain('"status":"fail"')
    expect(sent.text.length).toBeLessThan(15_000)
    // The model is never offered a tool to re-type the paste into.
    expect((model.doStreamCalls[0].tools ?? []).map((t) => t.name)).not.toContain("parseCargoOutput")
    // The UI gets the parse as a data part at the top of the reply.
    expect(body).toContain('"type":"data-cargo"')

    const [attempt] = await recentAttempts(state.db, "u1")
    expect(attempt).toMatchObject({ status: "fail" })
    await vi.waitFor(async () => {
      const saved = await stored()
      expect(saved).toHaveLength(2)
      expect(saved[1].parts[0]).toMatchObject({ type: "data-cargo", data: { status: "fail" } })
    })
    // The stored message keeps the end of the paste.
    const savedText = (await stored())[0].parts.map((p) => (p.type === "text" ? p.text : "")).join("")
    expect(savedText).toContain(summary)
  })

  it("runs the approved plan when the client sends back the answered plan card", async () => {
    await seed([userMessage("plan me", "u-1"), planRequest()])
    const res = await post({ moduleId: "getting-started", message: planAnswered(true) })
    expect(res.status).toBe(200)
    await res.text()
    await vi.waitFor(async () => {
      expect(await state.db.select().from(planVersion)).toHaveLength(1)
      const saved = await stored()
      expect(saved.map((m) => m.id)).toEqual(["u-1", "a1"])
      expect(saved[1].parts).toContainEqual(
        expect.objectContaining({ type: "tool-draftPlan", state: "output-available" }),
      )
    })
  })

  it("a declined plan change is recorded once, however often the answer arrives", async () => {
    await savePlanVersion(state.db, "u1", validPlan(), "first plan")
    await seed([userMessage("too hard", "u-1"), changeRequest()])
    const first = await post({ moduleId: "getting-started", message: changeAnswered(false) })
    expect(first.status).toBe(200)
    await first.text()
    await vi.waitFor(async () => {
      const saved = await stored()
      expect(saved[1].parts).toContainEqual(
        expect.objectContaining({ type: "tool-proposePlanChange", state: "output-denied" }),
      )
    })
    const second = await post({ moduleId: "getting-started", message: changeAnswered(false) })
    await second.text()
    const rows = await state.db.select().from(planProposal)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ userId: "u1", status: "declined", trigger: "repeated-error", reason: "more practice" })
    expect((rows[0].payload as { diff: unknown[] }).diff).toHaveLength(1)
    expect(await state.db.select().from(planVersion)).toHaveLength(1)
  })

  it("a client claiming a decline the server's copy doesn't have records nothing", async () => {
    await savePlanVersion(state.db, "u1", validPlan(), "first plan")
    const accepted = changeRequest()
    const part = accepted.parts[1] as Extract<UIMessage["parts"][number], { type: `tool-${string}` }>
    accepted.parts[1] = {
      ...part,
      state: "output-available",
      approval: { id: "approval-change", approved: true },
      output: { saved: true, version: 2, diff: [] },
    } as typeof part
    await seed([userMessage("too hard", "u-1"), accepted])
    const res = await post({ moduleId: "getting-started", message: changeAnswered(false) })
    await res.text()
    expect(await state.db.select().from(planProposal)).toHaveLength(0)
  })

  it("an accepted plan change records no decline", async () => {
    await savePlanVersion(state.db, "u1", validPlan(), "first plan")
    await seed([userMessage("too hard", "u-1"), changeRequest()])
    const res = await post({ moduleId: "getting-started", message: changeAnswered(true) })
    await res.text()
    await vi.waitFor(async () => expect(await state.db.select().from(planVersion)).toHaveLength(2))
    const rows = await state.db.select().from(planProposal)
    expect(rows.map((r) => r.status)).toEqual(["accepted"])
  })

  it("puts plan signals from the learner's attempts into the system prompt", async () => {
    await savePlanVersion(state.db, "u1", validPlan(), "first plan")
    for (let i = 0; i < 3; i++) {
      await state.db.insert(attempt).values({
        id: `att-${i}`,
        userId: "u1",
        lessonId: "ownership-2",
        status: "compile_error",
        summary: { diagnostics: [{ level: "error", code: "E0382", message: "moved" }] },
      })
    }
    const res = await post({ moduleId: "getting-started", message: userMessage("hi") })
    await res.text()
    const model = state.model as MockLanguageModelV4
    const system = model.doStreamCalls[0].prompt.find((m) => m.role === "system")
    expect(JSON.stringify(system)).toContain('E0382 seen 3 times on lesson \\"ownership-2\\"')
  })

  it("puts a Review due line in the system prompt, reading the plan once per turn (fix 7a)", async () => {
    await savePlanVersion(state.db, "u1", validPlan(), "first plan")
    // A first-try pass 14 days ago on module 1's lesson: its concepts read 25%, fading.
    const m = loadBackbone().modules[0]
    await state.db.insert(xpEvent).values({
      id: "x1",
      userId: "u1",
      amount: 160,
      reason: "boss",
      ref: `boss:${m.id}`,
      detail: "first-try",
      createdAt: new Date(Date.now() - 14 * 86_400_000),
    })
    state.planReads = 0
    const res = await post({ moduleId: "getting-started", message: userMessage("hi") })
    await res.text()
    const model = state.model as MockLanguageModelV4
    const system = JSON.stringify(model.doStreamCalls[0].prompt.find((p) => p.role === "system"))
    expect(system).toContain(`Review due: ${m.concepts.length} concepts (${m.concepts.slice(0, 5).map((c) => c.title).join(", ")}`)
    expect(system).toContain("has faded to 25% — suggest a review first")
    expect(state.planReads).toBe(1)
  })

  it("an unanswered plan card followed by a new message: still answers, and closes the card off", async () => {
    await seed([userMessage("plan me", "u-1"), planRequest()])
    const res = await post({ moduleId: "getting-started", message: userMessage("actually, one more thing", "u-2") })
    expect(res.status).toBe(200)
    const body = await res.text()
    expect(body).toContain("A trait is like an interface.")
    await vi.waitFor(async () => {
      const saved = await stored()
      expect(saved.map((m) => m.id).slice(0, 3)).toEqual(["u-1", "a1", "u-2"])
      expect(saved).toHaveLength(4)
      expect(saved[1].parts[1]).toMatchObject({ type: "tool-draftPlan", state: "output-denied" })
    })
    expect(await state.db.select().from(planVersion)).toHaveLength(0)
  })

  it("an approved plan answer stuck behind a later message (failed send) doesn't break the thread", async () => {
    await seed([userMessage("plan me", "u-1"), planAnswered(true)])
    const res = await post({ moduleId: "getting-started", message: userMessage("hello?", "u-2") })
    expect(res.status).toBe(200)
    expect(await res.text()).toContain("A trait is like an interface.")
  })

  it("over the cap on a plan answer: the stored thread stays valid for the next request", async () => {
    await seed([userMessage("plan me", "u-1"), planRequest()])
    await recordSpend(state.db, "u1", "anthropic/claude-sonnet-5-5", 5)
    const capped = await post({ moduleId: "getting-started", message: planAnswered(true) })
    expect(capped.status).toBe(200)
    expect(await capped.text()).toContain(JSON.stringify(CAP_MESSAGE(1)).slice(1, -1))
    const saved = await stored()
    expect(saved).toHaveLength(3)
    expect(saved[1].parts[1]).toMatchObject({ type: "tool-draftPlan", state: "output-denied" })
    expect(await state.db.select().from(planVersion)).toHaveLength(0)

    // Next day's budget (here: a higher cap): the thread still works.
    vi.stubEnv("RUSTLY_DAILY_CAP_USD", "100")
    const next = await post({ moduleId: "getting-started", message: userMessage("hi again", "u-2") })
    expect(next.status).toBe(200)
    expect(await next.text()).toContain("A trait is like an interface.")
    await vi.waitFor(async () => expect(await stored()).toHaveLength(5))
  })

  it("a failure before the reply starts: readable JSON error, and the message is saved", async () => {
    state.failCreate = true
    const res = await post({ moduleId: "getting-started", message: userMessage("what is a trait?") })
    expect(res.status).toBe(500)
    expect(res.headers.get("content-type")).toMatch(/json/)
    expect((await res.json()).error).toMatch(/Your message is saved/)
    expect((await stored()).map((m) => m.id)).toEqual(["m1"])
  })

  it("keeps every message when a stopped reply finishes after the learner sent the next one", async () => {
    const run1 = gatedModel("Reply to the first.")
    const run2 = gatedModel("Reply to the second.")
    const texts = async () =>
      (await stored()).map((m) => `${m.role}:${m.parts.map((p) => (p.type === "text" ? p.text : "")).join("")}`)

    // Run 1 starts; the learner presses Stop (the client goes away, the run goes on).
    state.model = run1.model
    const p1 = post({ moduleId: "getting-started", message: userMessage("first", "u1") })
    await vi.waitFor(async () => expect(await texts()).toEqual(["user:first"]))
    // The learner sends the next message: run 2's pre-run save.
    state.model = run2.model
    const p2 = post({ moduleId: "getting-started", message: userMessage("second", "u2") })
    await vi.waitFor(async () => expect(await texts()).toEqual(["user:first", "user:second"]))

    // Run 1 ends first, then run 2.
    run1.open()
    await (await p1).text()
    await vi.waitFor(async () => expect(await texts()).toContain("assistant:Reply to the first."))
    run2.open()
    await (await p2).text()
    await vi.waitFor(async () =>
      expect(await texts()).toEqual([
        "user:first",
        "assistant:Reply to the first.",
        "user:second",
        "assistant:Reply to the second.",
      ]),
    )
  })
})

describe("POST /api/rustly/tutor — createExercise", () => {
  const finish = (reason: "tool-calls" | "stop") => ({
    type: "finish" as const,
    finishReason: { unified: reason, raw: undefined },
    usage: {
      inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined },
      outputTokens: { total: 5, text: 5, reasoning: undefined },
    },
  })

  function exerciseModel() {
    const json = JSON.stringify(exerciseInput({ lessonId: undefined }))
    let call = 0
    return new MockLanguageModelV4({
      doStream: async () => {
        call += 1
        if (call === 1) {
          return {
            stream: simulateReadableStream({
              chunks: [
                { type: "tool-input-start", id: "call-ex", toolName: "createExercise" },
                { type: "tool-input-delta", id: "call-ex", delta: json.slice(0, 60) },
                { type: "tool-input-delta", id: "call-ex", delta: json.slice(60) },
                { type: "tool-input-end", id: "call-ex" },
                { type: "tool-call", toolCallId: "call-ex", toolName: "createExercise", input: json },
                finish("tool-calls"),
              ],
            }),
          }
        }
        return {
          stream: simulateReadableStream({
            chunks: [
              { type: "text-start", id: "t1" },
              { type: "text-delta", id: "t1", delta: "Run cargo test and paste the output." },
              { type: "text-end", id: "t1" },
              finish("stop"),
            ],
          }),
        }
      },
    })
  }

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("gives exercise turns a 300 s budget", () => {
    expect(maxDuration).toBe(300)
  })

  it("never streams or saves the hidden solution, nor shows it to the model again", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ success: true, stdout: "test result: ok. 1 passed", stderr: "" }))),
    )
    const model = exerciseModel()
    state.model = model
    const res = await post({ moduleId: "getting-started", message: userMessage("give me an exercise") })
    expect(res.status).toBe(200)
    const body = await res.text()
    expect(body).toContain("Run cargo test")
    expect(body).toContain("01-ownership-moves")
    expect(body).not.toContain("SECRET-SOLUTION")
    expect(body).not.toContain("SECRET-HINT")

    await vi.waitFor(async () => {
      const saved = await stored()
      expect(saved.map((m) => m.role)).toEqual(["user", "assistant"])
      expect(JSON.stringify(saved[1])).toContain("tool-createExercise")
    })
    expect(JSON.stringify(await stored())).not.toContain("SECRET-SOLUTION")
    expect(JSON.stringify(await state.db.select().from(chatMessage))).not.toContain("SECRET-SOLUTION")
    expect(JSON.stringify(await state.db.select().from(chatMessage))).not.toContain("SECRET-HINT")
    // The solution is kept only in the exercise row.
    const rows = await state.db.select().from(exercise)
    expect(rows).toHaveLength(1)
    expect(rows[0].solution).toBe(SECRET_SOLUTION)
    expect(rows[0].hints).toEqual(SECRET_HINTS)

    // Next turn: the history sent to the model has the solution hidden.
    state.model = streamingModel()
    const next = await post({ moduleId: "getting-started", message: userMessage("ok", "m2") })
    await next.text()
    const prompt = JSON.stringify((state.model as MockLanguageModelV4).doStreamCalls[0].prompt)
    expect(prompt).toContain("createExercise")
    expect(prompt).not.toContain("SECRET-SOLUTION")
    expect(prompt).not.toContain("SECRET-HINT")
  })

  it("redacts a solution found in loaded history", async () => {
    await seed([
      userMessage("give me an exercise", "m0"),
      {
        id: "a0",
        role: "assistant",
        parts: [
          { type: "step-start" },
          {
            type: "tool-createExercise",
            toolCallId: "call-old",
            state: "output-available",
            input: exerciseInput(),
            output: { saved: false, problem: "x" },
          },
        ],
      } as UIMessage,
    ])
    const res = await post({ moduleId: "getting-started", message: userMessage("next", "m1") })
    await res.text()
    const prompt = JSON.stringify((state.model as MockLanguageModelV4).doStreamCalls[0].prompt)
    expect(prompt).not.toContain("SECRET-SOLUTION")
    expect(prompt).not.toContain("SECRET-HINT")
    await vi.waitFor(async () => expect((await stored()).map((m) => m.role)).toEqual(["user", "assistant", "user", "assistant"]))
    expect(JSON.stringify(await stored())).not.toContain("SECRET-SOLUTION")
    expect(JSON.stringify(await stored())).not.toContain("SECRET-HINT")
  })
})

describe("POST /api/rustly/tutor — recordCodeReview (fix 6)", () => {
  const CODE = "fn review_secret_marker() {\n    let y = x.clone();\n    y\n}"
  const finish = (reason: "tool-calls" | "stop") => ({
    type: "finish" as const,
    finishReason: { unified: reason, raw: undefined },
    usage: {
      inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined },
      outputTokens: { total: 5, text: 5, reasoning: undefined },
    },
  })

  function reviewModel() {
    let call = 0
    return new MockLanguageModelV4({
      doStream: async () => {
        call += 1
        if (call === 1) {
          return {
            stream: simulateReadableStream({
              chunks: [
                { type: "tool-call", toolCallId: "call-cr", toolName: "recordCodeReview", input: JSON.stringify({ code: CODE }) },
                finish("tool-calls"),
              ],
            }),
          }
        }
        return {
          stream: simulateReadableStream({
            chunks: [
              { type: "text-start", id: "t1" },
              { type: "text-delta", id: "t1", delta: "One clone you can drop." },
              { type: "text-end", id: "t1" },
              finish("stop"),
            ],
          }),
        }
      },
    })
  }

  it("keeps the reviewed code out of the saved message and the next turn's model history", async () => {
    state.model = reviewModel()
    const res = await post({ moduleId: "getting-started", message: userMessage("review this please") })
    expect(res.status).toBe(200)
    // The live stream is left as is (the ruling: only saved messages and model history change).
    expect(await res.text()).toContain("review_secret_marker")
    await vi.waitFor(async () => {
      const saved = await stored()
      expect(saved.map((m) => m.role)).toEqual(["user", "assistant"])
      expect(JSON.stringify(saved[1])).toContain("tool-recordCodeReview")
    })
    expect(JSON.stringify(await state.db.select().from(chatMessage))).not.toContain("review_secret_marker")
    expect(JSON.stringify(await stored())).toContain("[4 lines of code]")

    state.model = streamingModel()
    const next = await post({ moduleId: "getting-started", message: userMessage("thanks", "m2") })
    await next.text()
    const prompt = JSON.stringify((state.model as MockLanguageModelV4).doStreamCalls[0].prompt)
    expect(prompt).toContain("recordCodeReview")
    expect(prompt).not.toContain("review_secret_marker")
  })

  it("redacts code found in loaded history before the model sees it", async () => {
    await seed([
      userMessage("review this", "m0"),
      {
        id: "a0",
        role: "assistant",
        parts: [
          { type: "step-start" },
          {
            type: "tool-recordCodeReview",
            toolCallId: "call-old",
            state: "output-available",
            input: { code: CODE },
            output: { clones: 1, unwraps: 0, lines: 4 },
          },
        ],
      } as UIMessage,
    ])
    const res = await post({ moduleId: "getting-started", message: userMessage("next", "m1") })
    await res.text()
    const prompt = JSON.stringify((state.model as MockLanguageModelV4).doStreamCalls[0].prompt)
    expect(prompt).not.toContain("review_secret_marker")
  })
})
