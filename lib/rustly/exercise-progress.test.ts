import { eq } from "drizzle-orm"
import { describe, expect, it } from "vitest"
import type { CargoResult } from "./cargo-output"
import { createTestDb } from "./db/client"
import { attempt, exercise, user } from "./db/schema"
import { agoLabel, attemptTests, exerciseInProgress, starterSignature, testSegments } from "./exercise-progress"
import { buildFiles, saveExercise } from "./exercises"
import { exerciseInput } from "./__fixtures__/exercise"

const result = (extra: Partial<CargoResult>): CargoResult => ({
  kind: "test",
  status: "fail",
  tests: [],
  passed: 0,
  failed: 0,
  diagnostics: [],
  truncated: false,
  ...extra,
})

describe("starterSignature", () => {
  it("is the first pub fn line of the starter, without pub and the opening brace", () => {
    const files = buildFiles(exerciseInput({ starter: "// hi\npub fn longest_word(s: &str) -> &str {\n    todo!()\n}\npub fn b() {}\n" }))
    expect(starterSignature(files)).toBe("fn longest_word(s: &str) -> &str")
  })
  it("ignores the tests file and is null without a pub fn", () => {
    const files = buildFiles(exerciseInput({ starter: "fn private() {}\n" }))
    expect(starterSignature(files)).toBeNull()
  })
})

describe("testSegments", () => {
  it("scales passed/total to 5 segments", () => {
    expect(testSegments(3, 5)).toBe(3)
    expect(testSegments(5, 5)).toBe(5)
    expect(testSegments(0, 4)).toBe(0)
    expect(testSegments(1, 2)).toBe(3)
  })
  it("fills all 5 only when every test passed", () => {
    expect(testSegments(19, 20)).toBe(4)
  })
  it("is 0 with no tests", () => {
    expect(testSegments(0, 0)).toBe(0)
  })
})

describe("attemptTests", () => {
  it("reads passed and total from a test run", () => {
    expect(attemptTests(result({ passed: 3, failed: 2 }))).toEqual({ passed: 3, total: 5 })
  })
  it("is null for a run without tests or a summary that isn't a cargo result", () => {
    expect(attemptTests(result({ kind: "build", status: "compile_error" }))).toBeNull()
    expect(attemptTests(null)).toBeNull()
    expect(attemptTests({ nope: 1 })).toBeNull()
  })
})

describe("agoLabel", () => {
  it("says minutes, hours or days", () => {
    expect(agoLabel(20_000)).toBe("just now")
    expect(agoLabel(4 * 60_000 + 10)).toBe("4 min ago")
    expect(agoLabel(3 * 3_600_000)).toBe("3 h ago")
    expect(agoLabel(3 * 86_400_000)).toBe("3 d ago")
  })
})

describe("exerciseInProgress", () => {
  async function setup() {
    const db = await createTestDb()
    await db.insert(user).values([
      { id: "u1", name: "U", email: "u@example.com" },
      { id: "u2", name: "V", email: "v@example.com" },
    ])
    return db
  }
  const at = (iso: string) => new Date(iso)

  it("is null when the module has no exercise", async () => {
    const db = await setup()
    await saveExercise(db, "u1", exerciseInput(), "verified", { moduleId: "other" })
    expect(await exerciseInProgress(db, "u1", "ownership")).toBeNull()
  })

  it("is the module's newest exercise with its last attempt's tests", async () => {
    const db = await setup()
    const old = await saveExercise(db, "u1", exerciseInput({ slug: "old" }), "verified", { moduleId: "ownership" })
    await db.update(exercise).set({ createdAt: at("2026-12-05T10:00:00Z") }).where(eqId(old.id))
    const ex = await saveExercise(
      db,
      "u1",
      exerciseInput({ slug: "ownership-02", starter: "pub fn longest_word(s: &str) -> &str {\n}\n" }),
      "verified",
      { moduleId: "ownership" },
    )
    await db.update(exercise).set({ createdAt: at("2026-12-06T10:00:00Z") }).where(eqId(ex.id))
    await db.insert(attempt).values([
      { id: "a1", userId: "u1", status: "fail", summary: result({ passed: 1, failed: 4 }), createdAt: at("2026-12-06T10:05:00Z") },
      { id: "a2", userId: "u1", status: "fail", summary: result({ passed: 3, failed: 2 }), createdAt: at("2026-12-06T10:10:00Z") },
      // another learner's newer attempt never counts
      { id: "a3", userId: "u2", status: "pass", summary: result({ passed: 5, failed: 0 }), createdAt: at("2026-12-06T10:11:00Z") },
    ])
    const got = await exerciseInProgress(db, "u1", "ownership", at("2026-12-06T10:14:00Z"))
    expect(got).toEqual({
      dir: "02-ownership-02",
      title: "Moves",
      signature: "fn longest_word(s: &str) -> &str",
      attempt: { tests: { passed: 3, total: 5 }, status: "fail", ago: "4 min ago" },
    })
  })

  it("has no attempt when nothing was pasted since it was created", async () => {
    const db = await setup()
    await db.insert(attempt).values({ id: "a0", userId: "u1", status: "pass", summary: result({ passed: 1 }), createdAt: at("2020-01-01T00:00:00Z") })
    await saveExercise(db, "u1", exerciseInput(), "verified", { moduleId: "ownership" })
    const got = await exerciseInProgress(db, "u1", "ownership")
    expect(got?.attempt).toBeNull()
  })

  it("stops at the next exercise, of any module", async () => {
    const db = await setup()
    const ex = await saveExercise(db, "u1", exerciseInput(), "verified", { moduleId: "ownership" })
    const next = await saveExercise(db, "u1", exerciseInput({ slug: "n" }), "verified", { moduleId: "traits" })
    await db.update(exercise).set({ createdAt: at("2026-12-06T10:00:00Z") }).where(eqId(ex.id))
    await db.update(exercise).set({ createdAt: at("2026-12-06T11:00:00Z") }).where(eqId(next.id))
    await db.insert(attempt).values({ id: "a1", userId: "u1", status: "pass", summary: result({ passed: 2 }), createdAt: at("2026-12-06T11:05:00Z") })
    const got = await exerciseInProgress(db, "u1", "ownership", at("2026-12-06T12:00:00Z"))
    expect(got?.attempt).toBeNull()
  })
})

const eqId = (id: string) => eq(exercise.id, id)
