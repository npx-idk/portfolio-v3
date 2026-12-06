import { describe, expect, it } from "vitest"
import { createTestDb } from "./db/client"
import { hintEvent, user } from "./db/schema"
import { saveExercise } from "./exercises"
import { hintLevelsUsed, nextHintLevel, revealHint } from "./hints"
import { exerciseInput, SECRET_HINTS } from "./__fixtures__/exercise"
import { revealHintApproval, tutorTools } from "./tutor/tools"

async function setup() {
  const db = await createTestDb()
  await db.insert(user).values([
    { id: "u1", name: "U", email: "u@example.com" },
    { id: "u2", name: "V", email: "v@example.com" },
  ])
  const { id } = await saveExercise(db, "u1", exerciseInput(), "verified")
  return { db, id }
}

describe("hint ladder", () => {
  it("goes 1, 2, 3, then done", async () => {
    const { db, id } = await setup()
    expect(await nextHintLevel(db, "u1", id)).toBe(1)
    expect(await revealHint(db, "u1", id)).toEqual({ level: 1, text: SECRET_HINTS[0], finalHint: false })
    expect(await nextHintLevel(db, "u1", id)).toBe(2)
    expect(await revealHint(db, "u1", id)).toEqual({ level: 2, text: SECRET_HINTS[1], finalHint: false })
    expect(await hintLevelsUsed(db, "u1", id)).toBe(2)
    expect(await revealHint(db, "u1", id)).toEqual({ level: 3, text: SECRET_HINTS[2], finalHint: true })
    expect(await nextHintLevel(db, "u1", id)).toBeNull()
    expect(await revealHint(db, "u1", id)).toEqual({ done: true })
    expect(await hintLevelsUsed(db, "u1", id)).toBe(3)
  })

  it("refuses another user's or an unknown exercise", async () => {
    const { db, id } = await setup()
    expect(await revealHint(db, "u2", id)).toEqual({ error: expect.any(String) })
    expect(await revealHint(db, "u1", "nope")).toEqual({ error: expect.any(String) })
    expect(await nextHintLevel(db, "u2", id)).toBeNull()
    expect(await hintLevelsUsed(db, "u2", id)).toBe(0)
    expect(await db.select().from(hintEvent)).toHaveLength(0)
  })

  it("never skips a level when two reveals run at once", async () => {
    const { db, id } = await setup()
    const results = await Promise.all([revealHint(db, "u1", id), revealHint(db, "u1", id)])
    const levels = results.map((r) => ("level" in r ? r.level : 0))
    expect(levels).toEqual([1, 1])
    expect(await hintLevelsUsed(db, "u1", id)).toBe(1)
    expect(await revealHint(db, "u1", id)).toMatchObject({ level: 2 })
  })
})

describe("revealHintApproval", () => {
  it("asks only when the next level is 3", async () => {
    const { db, id } = await setup()
    const approve = revealHintApproval({ db, userId: "u1", moduleId: "m" })
    expect(await approve({ exerciseId: id })).toBeUndefined()
    await revealHint(db, "u1", id)
    expect(await approve({ exerciseId: id })).toBeUndefined()
    await revealHint(db, "u1", id)
    expect(await approve({ exerciseId: id })).toBe("user-approval")
    await revealHint(db, "u1", id)
    expect(await approve({ exerciseId: id })).toBeUndefined()
  })

  it("never asks for an unknown or foreign exercise", async () => {
    const { db, id } = await setup()
    await revealHint(db, "u1", id)
    await revealHint(db, "u1", id)
    const other = revealHintApproval({ db, userId: "u2", moduleId: "m" })
    expect(await other({ exerciseId: id })).toBeUndefined()
    expect(await other({ exerciseId: "nope" })).toBeUndefined()
  })

  it("the tool reveals through the same ladder", async () => {
    const { db, id } = await setup()
    const tools = tutorTools({ db, userId: "u1", moduleId: "m" })
    const run = tools.revealHint.execute as (i: { exerciseId: string }, o: unknown) => Promise<unknown>
    expect(await run({ exerciseId: id }, {})).toMatchObject({ level: 1 })
  })
})
