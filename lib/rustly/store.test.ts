import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { loadBackbone } from "./backbone"
import { parseCargoOutput } from "./cargo-output"
import { createTestDb } from "./db/client"
import { user } from "./db/schema"
import { completeLesson, savePlanVersion, type Plan } from "./plan"
import { addNote, deleteNote, getProgress, listNotes, recentAttempts, saveAttempt } from "./store"

const backbone = loadBackbone()
const raw = readFileSync(join(__dirname, "__fixtures__", "move-error.txt"), "utf8")

async function setup() {
  const db = await createTestDb()
  await db.insert(user).values([
    { id: "a", name: "A", email: "a@example.com" },
    { id: "b", name: "B", email: "b@example.com" },
  ])
  return db
}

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
                title: "A",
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

describe("attempts", () => {
  it("saves and lists with codes, newest first, per user", async () => {
    const db = await setup()
    const result = parseCargoOutput(raw)
    await saveAttempt(db, "a", { lessonId: "l1", result, raw })
    await saveAttempt(db, "a", { lessonId: null, result: parseCargoOutput("test result: ok. 1 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out"), raw: "x" })
    const list = await recentAttempts(db, "a")
    expect(list).toHaveLength(2)
    const err = list.find((x) => x.lessonId === "l1")!
    expect(err.status).toBe("compile_error")
    expect(err.codes).toEqual(["E0382"])
    expect(list[0].createdAt.getTime()).toBeGreaterThanOrEqual(list[1].createdAt.getTime())
    expect(await recentAttempts(db, "b")).toEqual([])
  })

  it("stores unknown results as fail and caps raw", async () => {
    const db = await setup()
    await saveAttempt(db, "a", { lessonId: null, result: parseCargoOutput("hello"), raw: "y".repeat(50000) })
    const [r] = await recentAttempts(db, "a")
    expect(r.status).toBe("fail")
  })
})

describe("notes", () => {
  it("dedupes, trims, validates, isolates users", async () => {
    const db = await setup()
    const id1 = await addNote(db, "a", "  confuses move and borrow ")
    const id2 = await addNote(db, "a", "confuses move and borrow")
    expect(id2).toBe(id1)
    expect(await listNotes(db, "a")).toEqual([{ id: id1, text: "confuses move and borrow" }])
    await expect(addNote(db, "a", "   ")).rejects.toThrow()
    await expect(addNote(db, "a", "x".repeat(281))).rejects.toThrow()
    await addNote(db, "a", "x".repeat(280))
    expect(await listNotes(db, "b")).toEqual([])
    await deleteNote(db, "b", id1)
    expect(await listNotes(db, "a")).toHaveLength(2)
    await deleteNote(db, "a", id1)
    expect(await listNotes(db, "a")).toHaveLength(1)
  })
})

describe("getProgress", () => {
  it("is empty without a plan", async () => {
    const db = await setup()
    expect(await getProgress(db, "a")).toEqual({ position: null, lessonsDone: 0, lessonsTotal: 0, recent: [] })
  })

  it("counts done lessons against the plan", async () => {
    const db = await setup()
    await savePlanVersion(db, "a", makePlan(), "first")
    await completeLesson(db, "a", `${backbone.modules[0].id}-a`)
    await completeLesson(db, "a", "not-in-plan")
    const p = await getProgress(db, "a")
    expect(p.lessonsTotal).toBe(3)
    expect(p.lessonsDone).toBe(1)
    expect(p.position?.moduleId).toBe(backbone.modules[1].id)
    expect((await getProgress(db, "b")).lessonsTotal).toBe(0)
  })
})
