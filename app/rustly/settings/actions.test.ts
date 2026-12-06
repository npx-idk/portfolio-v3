import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createTestDb, type Db } from "@/lib/rustly/db/client"
import { user } from "@/lib/rustly/db/schema"
import { GENERIC_SAVE_ERROR } from "@/lib/rustly/user-error"

const state = vi.hoisted(() => ({ db: undefined as unknown as Db }))

vi.mock("next/cache", () => ({ revalidatePath: () => {} }))
vi.mock("@/lib/rustly/auth", () => ({
  getUser: async () => ({ id: "u1", email: "u1@example.com", name: "U" }),
  requireUser: async () => ({ id: "u1", email: "u1@example.com", name: "U" }),
}))
vi.mock("@/lib/rustly/db/client", async (importOriginal) => {
  const mod = await importOriginal<typeof import("@/lib/rustly/db/client")>()
  return { ...mod, getDb: async () => state.db }
})

const { createTokenAction } = await import("./actions")

/** A database whose every query fails with an internal message. */
const brokenDb = () => {
  const boom = () => {
    throw new Error('connect ECONNREFUSED postgres://admin:hunter2@10.0.0.5/rustly relation "cli_token"')
  }
  return { select: boom, insert: boom, update: boom, delete: boom } as unknown as Db
}

beforeEach(async () => {
  state.db = await createTestDb()
  await state.db.insert(user).values({ id: "u1", name: "U", email: "u1@example.com" })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe("createTokenAction (fix 13)", () => {
  it("passes known messages through", async () => {
    expect(await createTokenAction("   ")).toEqual({ ok: false, error: "Give the token a name." })
    expect(await createTokenAction("x".repeat(41))).toEqual({ ok: false, error: "The name is longer than 40 characters." })
    for (let i = 0; i < 5; i++) expect(await createTokenAction(`t${i}`)).toMatchObject({ ok: true })
    expect(await createTokenAction("sixth")).toEqual({
      ok: false,
      error: "You already have 5 active tokens. Revoke one first.",
    })
  })

  it("an unexpected error returns the generic message and is logged on the server", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {})
    state.db = brokenDb()
    const res = await createTokenAction("laptop")
    expect(res).toEqual({ ok: false, error: GENERIC_SAVE_ERROR })
    expect(JSON.stringify(res)).not.toContain("hunter2")
    expect(log).toHaveBeenCalled()
    expect(String(log.mock.calls[0].slice(1))).toContain("hunter2")
  })
})
