import { simulateReadableStream, type UIMessage } from "ai"
import { MockLanguageModelV4 } from "ai/test"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { createTestDb, type Db } from "@/lib/rustly/db/client"
import { user } from "@/lib/rustly/db/schema"
import { CAP_MESSAGE, recordSpend, spentToday } from "@/lib/rustly/spend"
import { getOrCreateThread, loadMessages } from "@/lib/rustly/store"

const state = vi.hoisted(() => ({
  db: undefined as unknown as Db,
  signedIn: true,
  model: undefined as unknown,
}))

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
    createTutor: (ctx: Parameters<typeof mod.createTutor>[0], opts: Parameters<typeof mod.createTutor>[1]) =>
      mod.createTutor(ctx, { ...opts, model: state.model as MockLanguageModelV4 }),
  }
})

const { POST } = await import("./route")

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

const userMessage = (text: string): UIMessage => ({
  id: "m1",
  role: "user",
  parts: [{ type: "text", text }],
})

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
})

describe("POST /api/rustly/tutor", () => {
  it("returns 401 when signed out", async () => {
    state.signedIn = false
    const res = await post({ moduleId: "getting-started", messages: [userMessage("hi")] })
    expect(res.status).toBe(401)
  })

  it("returns 400 for an unknown module", async () => {
    const res = await post({ moduleId: "nope", messages: [userMessage("hi")] })
    expect(res.status).toBe(400)
  })

  it("returns 400 for messages that are not UI messages", async () => {
    const res = await post({ moduleId: "getting-started", messages: [{ role: "user", text: "hi" }] })
    expect(res.status).toBe(400)
  })

  it("over the cap: replies with the cap message, saves it, and never calls the model", async () => {
    await recordSpend(state.db, "u1", "anthropic/claude-sonnet-5-5", 5)
    const res = await post({ moduleId: "getting-started", messages: [userMessage("what is a trait?")] })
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
    const res = await post({ moduleId: "getting-started", messages: [userMessage("what is a trait?")] })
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
    const res = await post({ moduleId: "getting-started", messages: [userMessage("what is a trait?")] })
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

  it("caps the latest user message at 40,000 characters", async () => {
    const res = await post({ moduleId: "getting-started", messages: [userMessage("x".repeat(50_000))] })
    expect(res.status).toBe(200)
    await res.text()
    const model = state.model as MockLanguageModelV4
    const prompt = model.doStreamCalls[0].prompt
    const last = prompt[prompt.length - 1]
    const sent = last.role === "user" ? last.content.map((p) => (p.type === "text" ? p.text : "")).join("") : ""
    expect(sent.length).toBe(40_000)
  })
})
