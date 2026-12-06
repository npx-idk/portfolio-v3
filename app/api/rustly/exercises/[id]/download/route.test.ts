import { strFromU8, unzipSync } from "fflate"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createTestDb, type Db } from "@/lib/rustly/db/client"
import { user } from "@/lib/rustly/db/schema"
import { saveExercise, signDownload } from "@/lib/rustly/exercises"
import { exerciseInput } from "@/lib/rustly/__fixtures__/exercise"

const state = vi.hoisted(() => ({
  db: undefined as unknown as Db,
  userId: "u1" as string | null,
}))

vi.mock("@/lib/rustly/auth", () => ({
  getUser: async () => (state.userId ? { id: state.userId, email: `${state.userId}@example.com`, name: "U" } : null),
}))

vi.mock("@/lib/rustly/db/client", async (importOriginal) => {
  const mod = await importOriginal<typeof import("@/lib/rustly/db/client")>()
  return { ...mod, getDb: async () => state.db }
})

const { GET } = await import("./route")
const { GET: COMMAND } = await import("../command/route")

let exId = ""

beforeEach(async () => {
  vi.stubEnv("BETTER_AUTH_SECRET", "test-secret-test-secret-test-secret")
  vi.stubEnv("BETTER_AUTH_URL", "https://rustly.test")
  state.db = await createTestDb()
  await state.db.insert(user).values([
    { id: "u1", name: "U", email: "u1@example.com" },
    { id: "u2", name: "V", email: "u2@example.com" },
  ])
  state.userId = "u1"
  exId = (await saveExercise(state.db, "u1", exerciseInput(), "verified")).id
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

function download(id: string, token?: string) {
  const url = `http://localhost/api/rustly/exercises/${id}/download${token === undefined ? "" : `?t=${encodeURIComponent(token)}`}`
  return GET(new Request(url), { params: Promise.resolve({ id }) })
}

describe("GET /api/rustly/exercises/[id]/download", () => {
  it("serves the owner a zip", async () => {
    const res = await download(exId)
    expect(res.status).toBe(200)
    expect(res.headers.get("content-type")).toBe("application/zip")
    expect(res.headers.get("content-disposition")).toBe('attachment; filename="01-ownership-moves.zip"')
    const files = unzipSync(new Uint8Array(await res.arrayBuffer()))
    expect(Object.keys(files)).toContain("01-ownership-moves/Cargo.toml")
    expect(strFromU8(files["01-ownership-moves/src/lib.rs"])).toContain("todo!()")
    expect(JSON.stringify(Object.values(files).map((f) => strFromU8(f)))).not.toContain("SECRET-SOLUTION")
  })

  it("404s for another user's exercise and for an unknown id", async () => {
    state.userId = "u2"
    expect((await download(exId)).status).toBe(404)
    expect((await download("nope")).status).toBe(404)
  })

  it("401s when signed out without a token", async () => {
    state.userId = null
    expect((await download(exId)).status).toBe(401)
  })

  it("serves a valid signed token without a session", async () => {
    state.userId = null
    const res = await download(exId, signDownload(exId, "u1"))
    expect(res.status).toBe(200)
    expect(res.headers.get("content-type")).toBe("application/zip")
  })

  it("401s for an expired, tampered or wrong-exercise token", async () => {
    state.userId = null
    const old = signDownload(exId, "u1", Date.now() - 2 * 3_600_000)
    expect((await download(exId, old)).status).toBe(401)
    expect((await download(exId, signDownload(exId, "u1") + "x")).status).toBe(401)
    expect((await download(exId, signDownload("other", "u1"))).status).toBe(401)
  })

  it("404s a valid token whose user no longer owns the id", async () => {
    state.userId = null
    expect((await download("nope", signDownload("nope", "u1"))).status).toBe(404)
  })

  it("serves by session only when BETTER_AUTH_SECRET is missing", async () => {
    vi.stubEnv("BETTER_AUTH_SECRET", "")
    expect((await download(exId)).status).toBe(200)
    state.userId = null
    expect((await download(exId, "a.b")).status).toBe(401)
  })
})

describe("GET /api/rustly/exercises/[id]/command", () => {
  const command = (id: string) =>
    COMMAND(new Request(`http://localhost/api/rustly/exercises/${id}/command`), { params: Promise.resolve({ id }) })

  it("returns a shell command with a fresh signed URL", async () => {
    const res = await command(exId)
    expect(res.status).toBe(200)
    const { command: cmd } = (await res.json()) as { command: string }
    expect(cmd).toMatch(/^mkdir -p ~\/rustly\/exercises\/01-ownership-moves && /)
    const url = /curl -fsSL '([^']+)'/.exec(cmd)![1]
    expect(url.startsWith(`https://rustly.test/api/rustly/exercises/${exId}/download?t=`)).toBe(true)
    const token = new URL(url).searchParams.get("t")!
    state.userId = null
    expect((await download(exId, token)).status).toBe(200)
  })

  it("500s for a base URL that would break the shell quoting", async () => {
    vi.stubEnv("BETTER_AUTH_URL", "https://rustly.test/'; rm -rf ~; echo '")
    const res = await command(exId)
    expect(res.status).toBe(500)
    expect(JSON.stringify(await res.json())).not.toContain("rm -rf")
  })

  it("401s signed out and 404s another user's exercise", async () => {
    state.userId = null
    expect((await command(exId)).status).toBe(401)
    state.userId = "u2"
    expect((await command(exId)).status).toBe(404)
  })
})
