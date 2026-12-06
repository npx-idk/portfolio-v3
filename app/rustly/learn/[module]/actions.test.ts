import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createTestDb, type Db } from "@/lib/rustly/db/client"
import { learnerNote, user } from "@/lib/rustly/db/schema"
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

const { addNoteAction, updateNoteAction } = await import("./actions")

const brokenDb = () => {
  const boom = () => {
    throw new Error('duplicate key value violates unique constraint "learner_note_pkey" (password=hunter2)')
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

describe("note actions (fix 13)", () => {
  it("addNoteAction passes known messages through", async () => {
    expect(await addNoteAction("  ")).toEqual({ ok: false, error: "Note is empty." })
    expect(await addNoteAction("x".repeat(281))).toEqual({ ok: false, error: "Note is longer than 280 characters." })
    expect(await addNoteAction("likes small examples")).toMatchObject({ ok: true })
  })

  it("addNoteAction: an unexpected error is generic for the learner and logged on the server", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {})
    state.db = brokenDb()
    const res = await addNoteAction("likes small examples")
    expect(res).toEqual({ ok: false, error: GENERIC_SAVE_ERROR })
    expect(JSON.stringify(res)).not.toContain("hunter2")
    expect(log).toHaveBeenCalled()
  })

  it("updateNoteAction passes known messages through", async () => {
    await state.db.insert(learnerNote).values({ id: "n1", userId: "u1", text: "old" })
    expect(await updateNoteAction("n1", " ")).toEqual({ ok: false, error: "Note is empty." })
    expect(await updateNoteAction("nope", "new")).toEqual({ ok: false, error: "Note not found." })
    expect(await updateNoteAction("n1", "new")).toEqual({ ok: true })
  })

  it("updateNoteAction: an unexpected error is generic for the learner and logged on the server", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {})
    state.db = brokenDb()
    const res = await updateNoteAction("n1", "new text")
    expect(res).toEqual({ ok: false, error: GENERIC_SAVE_ERROR })
    expect(log).toHaveBeenCalled()
  })
})
