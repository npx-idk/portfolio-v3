import { readFileSync } from "node:fs"
import { join } from "node:path"
import { strFromU8, unzipSync } from "fflate"
import { eq } from "drizzle-orm"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { loadBackbone } from "@/lib/rustly/backbone"
import { createToken, listTokens, revokeToken } from "@/lib/rustly/cli-token"
import { createTestDb, type Db } from "@/lib/rustly/db/client"
import { attempt, user } from "@/lib/rustly/db/schema"
import { saveExercise } from "@/lib/rustly/exercises"
import { savePlanVersion, type Plan } from "@/lib/rustly/plan"
import { exerciseInput } from "@/lib/rustly/__fixtures__/exercise"

const state = vi.hoisted(() => ({ db: undefined as unknown as Db }))

// A live session for u1 on every request: the CLI routes must ignore it.
vi.mock("@/lib/rustly/auth", () => ({
  getUser: async () => ({ id: "u1", email: "u1@example.com", name: "U" }),
  requireUser: async () => ({ id: "u1", email: "u1@example.com", name: "U" }),
}))

vi.mock("@/lib/rustly/db/client", async (importOriginal) => {
  const mod = await importOriginal<typeof import("@/lib/rustly/db/client")>()
  return { ...mod, getDb: async () => state.db }
})

const { GET: STATUS } = await import("./status/route")
const { GET: EXERCISE } = await import("./exercises/[id]/route")
const { POST: ATTEMPT } = await import("./attempts/route")

const backbone = loadBackbone()
const fixture = (name: string) => readFileSync(join(process.cwd(), "lib/rustly/__fixtures__", name), "utf8")

function makePlan(): Plan {
  return {
    learner: { background: "TS", goals: "Rust", hoursPerWeek: 5 },
    modules: backbone.modules.map((m, i) =>
      i < 3
        ? {
            moduleId: m.id,
            detail: "lessons" as const,
            lessons: [
              {
                id: `${m.id}-a`,
                title: `Lesson ${m.id}`,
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

let token = ""
let otherToken = ""

beforeEach(async () => {
  vi.stubEnv("RUSTLY_ALLOWED_EMAILS", "u1@example.com,u2@example.com")
  state.db = await createTestDb()
  await state.db.insert(user).values([
    { id: "u1", name: "U", email: "u1@example.com" },
    { id: "u2", name: "V", email: "u2@example.com" },
  ])
  token = (await createToken(state.db, "u1", "laptop")).token
  otherToken = (await createToken(state.db, "u2", "theirs")).token
})

const headers = (t?: string, extra: Record<string, string> = {}) => ({
  ...(t === undefined ? {} : { authorization: `Bearer ${t}` }),
  ...extra,
})

const status = (h: Record<string, string>) => STATUS(new Request("http://localhost/api/rustly/cli/status", { headers: h }))
const exercise = (id: string, h: Record<string, string>) =>
  EXERCISE(new Request(`http://localhost/api/rustly/cli/exercises/${id}`, { headers: h }), {
    params: Promise.resolve({ id }),
  })
const post = (body: string, h: Record<string, string>) =>
  ATTEMPT(
    new Request("http://localhost/api/rustly/cli/attempts", {
      method: "POST",
      headers: { "content-type": "application/json", ...h },
      body,
    }),
  )

describe("GET /api/rustly/cli/status", () => {
  it("401s with no header", async () => {
    const res = await status({})
    expect(res.status).toBe(401)
    expect(res.headers.get("cache-control")).toBe("no-store")
    expect(await res.json()).toEqual({ error: expect.any(String) })
  })

  it("401s with only a session cookie (and a live session)", async () => {
    const res = await status({ cookie: `better-auth.session_token=abc; rustly_guest=1` })
    expect(res.status).toBe(401)
  })

  it("401s with a revoked or unknown token", async () => {
    expect((await status(headers("rly_unknown"))).status).toBe(401)
  })

  it("401s a revoked token at the HTTP level", async () => {
    expect((await status(headers(token))).status).toBe(200)
    const [mine] = await listTokens(state.db, "u1")
    await revokeToken(state.db, "u1", mine.id)
    const res = await status(headers(token))
    expect(res.status).toBe(401)
    expect(res.headers.get("cache-control")).toBe("no-store")
  })

  it("401s a valid token whose user was removed from the allow-list, on every CLI route", async () => {
    vi.stubEnv("RUSTLY_ALLOWED_EMAILS", "u2@example.com")
    const { id } = await saveExercise(state.db, "u1", exerciseInput(), "verified")
    expect((await status(headers(token))).status).toBe(401)
    expect((await exercise(id, headers(token))).status).toBe(401)
    expect((await post(JSON.stringify({ output: "x" }), headers(token))).status).toBe(401)
    expect(await state.db.select().from(attempt)).toHaveLength(0)
    // Still on the list: u2's token works.
    expect((await status(headers(otherToken))).status).toBe(200)
  })

  it("200s with a valid token: nulls without a plan or exercise", async () => {
    const res = await status(headers(token))
    expect(res.status).toBe(200)
    expect(res.headers.get("cache-control")).toBe("no-store")
    expect(await res.json()).toEqual({ lesson: null, exercise: null })
  })

  it("returns the current lesson and the newest exercise for the token's user", async () => {
    await savePlanVersion(state.db, "u1", makePlan(), "first")
    await saveExercise(state.db, "u1", exerciseInput({ slug: "first-one", title: "First" }), "verified")
    const newest = await saveExercise(state.db, "u1", exerciseInput({ slug: "second-one", title: "Second" }), "verified")
    await saveExercise(state.db, "u2", exerciseInput({ slug: "not-mine", title: "Theirs" }), "verified")
    const res = await status(headers(token))
    const m = backbone.modules[0]
    expect(await res.json()).toEqual({
      lesson: { moduleId: m.id, lessonId: `${m.id}-a`, title: `Lesson ${m.id}` },
      exercise: { id: newest.id, number: 2, title: "Second", dir: "02-second-one" },
    })
  })
})

describe("GET /api/rustly/cli/exercises/:id", () => {
  it("serves the token user's exercise as a zip without the solution", async () => {
    const { id } = await saveExercise(state.db, "u1", exerciseInput(), "verified")
    const res = await exercise(id, headers(token))
    expect(res.status).toBe(200)
    expect(res.headers.get("content-type")).toBe("application/zip")
    expect(res.headers.get("cache-control")).toBe("no-store")
    const files = unzipSync(new Uint8Array(await res.arrayBuffer()))
    expect(Object.keys(files)).toContain("01-ownership-moves/src/lib.rs")
    expect(JSON.stringify(Object.values(files).map((f) => strFromU8(f)))).not.toContain("SECRET-SOLUTION")
  })

  it("404s another user's id and an unknown id alike", async () => {
    const { id } = await saveExercise(state.db, "u1", exerciseInput(), "verified")
    const a = await exercise(id, headers(otherToken))
    const b = await exercise("nope", headers(otherToken))
    expect(a.status).toBe(404)
    expect(b.status).toBe(404)
    expect(await a.json()).toEqual(await b.json())
    expect(a.headers.get("cache-control")).toBe("no-store")
  })

  it("401s without a token, even with a session", async () => {
    const { id } = await saveExercise(state.db, "u1", exerciseInput(), "verified")
    expect((await exercise(id, { cookie: "better-auth.session_token=abc" })).status).toBe(401)
  })
})

describe("POST /api/rustly/cli/attempts", () => {
  it("parses, saves with source cli and the current lesson, and returns the status", async () => {
    await savePlanVersion(state.db, "u1", makePlan(), "first")
    const res = await post(JSON.stringify({ output: fixture("move-error.txt") }), headers(token))
    expect(res.status).toBe(200)
    expect(res.headers.get("cache-control")).toBe("no-store")
    const body = (await res.json()) as { status: string; summary: { diagnostics: { code: string }[] } }
    expect(body.status).toBe("compile_error")
    expect(body.summary.diagnostics[0].code).toBe("E0382")
    const rows = await state.db.select().from(attempt).where(eq(attempt.userId, "u1"))
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ source: "cli", status: "compile_error", lessonId: `${backbone.modules[0].id}-a` })
  })

  it("saves a passing run with a null lesson when there is no plan", async () => {
    const res = await post(JSON.stringify({ output: fixture("tests-pass.txt") }), headers(token))
    expect((await res.json()).status).toBe("pass")
    const [row] = await state.db.select().from(attempt)
    expect(row).toMatchObject({ source: "cli", lessonId: null, userId: "u1" })
  })

  it("413s when the body is over 200 KB and saves nothing", async () => {
    const res = await post(JSON.stringify({ output: "x".repeat(204_800) }), headers(token))
    expect(res.status).toBe(413)
    expect(res.headers.get("cache-control")).toBe("no-store")
    expect(await state.db.select().from(attempt)).toHaveLength(0)
  })

  it("413s on a content-length over 200 KB before reading the body", async () => {
    const req = new Request("http://localhost/api/rustly/cli/attempts", {
      method: "POST",
      headers: { "content-type": "application/json", "content-length": "204801", ...headers(token) },
      body: JSON.stringify({ output: "small" }),
    })
    const res = await ATTEMPT(req)
    expect(res.status).toBe(413)
    expect(res.headers.get("cache-control")).toBe("no-store")
    expect(req.bodyUsed).toBe(false)
    expect(await state.db.select().from(attempt)).toHaveLength(0)
  })

  it("400s for a body that isn't JSON or has no output string", async () => {
    for (const body of ["not json", "{}", JSON.stringify({ output: 5 }), "null", "[]"]) {
      const res = await post(body, headers(token))
      expect(res.status, body).toBe(400)
      expect(await res.json()).toEqual({ error: expect.any(String) })
    }
    expect(await state.db.select().from(attempt)).toHaveLength(0)
  })

  it("401s without a token, even with a session, and saves nothing", async () => {
    const res = await post(JSON.stringify({ output: "x" }), { cookie: "better-auth.session_token=abc" })
    expect(res.status).toBe(401)
    expect(await state.db.select().from(attempt)).toHaveLength(0)
  })
})
