import { describe, expect, it } from "vitest"
import { loadBackbone } from "./backbone"
import { createTestDb } from "./db/client"
import { planVersion, reviewEvent, user, xpEvent } from "./db/schema"
import { saveExercise } from "./exercises"
import { exerciseInput } from "./__fixtures__/exercise"
import {
  conceptMastery,
  evidenceFor,
  masteryFrom,
  masteryOf,
  moduleMastery,
  type Evidence,
  unlockedFrom,
} from "./mastery"
import type { Plan } from "./plan"
import type { XpDetail } from "./xp"

const backbone = loadBackbone()
const NOW = new Date("2026-12-06T12:00:00Z")
const DAY = 86_400_000
const ago = (days: number) => new Date(NOW.getTime() - days * DAY)
const ev = (weight: number, at: Date, kind: Evidence["kind"] = "exercise", conceptId = "c"): Evidence => ({
  conceptId,
  weight,
  at,
  kind,
})

describe("masteryFrom (pure)", () => {
  it("one first-try pass now gives 100 and mastered", () => {
    const m = masteryFrom([ev(1, NOW)], NOW).get("c")
    expect(m).toEqual({ conceptId: "c", mastery: 100, state: "mastered", lastAt: NOW, halfLifeDays: 7, lastEvidenceAt: NOW })
  })

  it("the same pass 7 days ago (one half-life) gives 50 and fading", () => {
    const m = masteryFrom([ev(1, ago(7))], NOW).get("c")
    expect(m).toMatchObject({ mastery: 50, state: "fading", halfLifeDays: 7 })
  })

  it("a pass 14 days ago with one correct review 7 days ago: half-life 14, decay from the review", () => {
    // Decided: half-life 7 x 2^1 = 14; strength 1 - (1-1)(1-0.6) = 1; the review is the last
    // positive evidence, 7 days ago: 100 x 0.5^(7/14) = 70.7 -> 71. (The brief says "about 50";
    // that figure needs the clock to run from the pass, which the Decided formula doesn't say.)
    const m = masteryFrom([ev(1, ago(14)), ev(0.6, ago(7), "review")], NOW).get("c")
    expect(m).toMatchObject({ halfLifeDays: 14, mastery: 71, lastAt: ago(7) })
    // One half-life after that review reads half the strength.
    const later = masteryFrom([ev(1, ago(21)), ev(0.6, ago(14), "review")], NOW).get("c")
    expect(later).toMatchObject({ halfLifeDays: 14, mastery: 50, state: "fading" })
  })

  it("a solution-shown event alone gives 20 and started; it can never reach mastered", () => {
    expect(masteryFrom([ev(0.2, NOW)], NOW).get("c")).toMatchObject({ mastery: 20, state: "started" })
  })

  it("an unseen concept gives 0 and new", () => {
    const map = masteryFrom([ev(1, NOW)], NOW)
    expect(map.has("unseen")).toBe(false)
    expect(masteryOf(map, "unseen")).toEqual({
      conceptId: "unseen",
      mastery: 0,
      state: "new",
      lastAt: null,
      halfLifeDays: 7,
    })
  })

  it("a wrong review lowers strength but not below 0", () => {
    expect(masteryFrom([ev(1, NOW), ev(-0.3, NOW, "review")], NOW).get("c")).toMatchObject({
      mastery: 70,
      // Peak strength was 1.0, now below 80.
      state: "fading",
    })
    expect(masteryFrom([ev(0.2, ago(1)), ev(-0.3, NOW, "review")], NOW).get("c")).toMatchObject({
      mastery: 0,
      state: "new",
    })
  })

  it("two counted correct reviews on the same day double the half-life once", () => {
    const sameDay = new Date(ago(3).getTime() + 3_600_000)
    const m = masteryFrom([ev(1, ago(10)), ev(0.6, ago(3), "review"), ev(0.6, sameDay, "review")], NOW).get("c")
    expect(m?.halfLifeDays).toBe(14)
    // On separate days, each made while the concept was due (below 80), they double twice.
    // (Fix 2: the second review moved from ago(3) to a point where mastery is back under 80.)
    const two = masteryFrom([ev(1, ago(20)), ev(0.6, ago(13), "review"), ev(0.6, ago(3), "review")], NOW).get("c")
    expect(two?.halfLifeDays).toBe(28)
  })

  it("a correct review less than a day after a pass does not extend the half-life", () => {
    const m = masteryFrom([ev(1, ago(1)), ev(0.6, new Date(ago(1).getTime() + 3_600_000), "review")], NOW).get("c")
    expect(m?.halfLifeDays).toBe(7)
  })

  it("diminishing returns: two 0.5s give 0.75; order of input doesn't matter", () => {
    const m = masteryFrom([ev(0.5, NOW), ev(0.5, ago(0.001))].reverse(), NOW).get("c")
    expect(m).toMatchObject({ mastery: 75, state: "started" })
  })

  it("a wrong review then a correct review recovers to at least 0.8 (replayed in time order)", () => {
    // Fix 1: pass 1.0 -> 1; wrong -0.3 -> 0.7; correct 0.6 -> 0.7 + 0.6 x 0.3 = 0.88.
    const m = masteryFrom([ev(1, NOW), ev(-0.3, NOW, "review"), ev(0.6, NOW, "review")], NOW).get("c")
    expect(m?.mastery).toBeGreaterThanOrEqual(80)
    expect(m).toMatchObject({ mastery: 88, state: "mastered" })
  })

  it("strength never goes below 0, and later positive evidence starts again from 0", () => {
    const sink = [ev(0.2, ago(3)), ev(-0.3, ago(2), "review"), ev(-0.3, ago(1.5), "review")]
    expect(masteryFrom(sink, ago(1.5)).get("c")).toMatchObject({ mastery: 0, state: "new" })
    // From 0, a 0.4 check gives 0.4 (not 0.4 - 0.6 debt).
    const m = masteryFrom([...sink, ev(0.4, NOW, "check")], NOW).get("c")
    expect(m).toMatchObject({ mastery: 40, state: "started" })
  })

  it("daily correct reviews on a mastered concept leave the half-life unchanged", () => {
    // Fix 2: each review comes while mastery is still >= 80, so it isn't due and doesn't double.
    const reviews = [4, 3, 2, 1].map((d) => ev(0.6, ago(d), "review"))
    const m = masteryFrom([ev(1, ago(5)), ...reviews], NOW).get("c")
    expect(m?.halfLifeDays).toBe(7)
  })

  it("keeps concepts apart", () => {
    const map = masteryFrom([ev(1, NOW, "boss", "a"), ev(0.4, NOW, "check", "b")], NOW)
    expect(map.get("a")?.mastery).toBe(100)
    expect(map.get("b")?.mastery).toBe(40)
  })
})

describe("moduleMastery", () => {
  it("is the mean over the module's required concepts, 0 when none", () => {
    const mod = backbone.modules[0]
    const [c1, c2] = mod.concepts.map((c) => c.id)
    const map = masteryFrom([ev(1, NOW, "exercise", c1), ev(0.2, NOW, "exercise", c2)], NOW)
    const result = moduleMastery(map, backbone)
    expect(result.get(mod.id)).toBe((100 + 20) / mod.concepts.length)
    expect(result.get(backbone.modules[1].id)).toBe(0)
    expect(result.size).toBe(backbone.modules.length)
  })
})

// --- PGlite integration ---

async function setup() {
  const db = await createTestDb()
  await db.insert(user).values([
    { id: "u1", name: "U", email: "u@example.com" },
    { id: "u2", name: "V", email: "v@example.com" },
  ])
  return db
}

const ownership = backbone.modules.find((m) => m.id === "ownership-borrowing")!

function plan(lessons: { id: string; moduleId: string; concepts: string[] }[]): Plan {
  return {
    learner: { background: "TS", goals: "Ship Rust", hoursPerWeek: 5 },
    modules: backbone.modules.map((m) => {
      const mine = lessons.filter((l) => l.moduleId === m.id)
      return mine.length
        ? {
            moduleId: m.id,
            detail: "lessons" as const,
            lessons: mine.map((l) => ({
              id: l.id,
              title: l.id,
              goal: "Use it",
              concepts: l.concepts,
              exercise: "Write it",
              minutes: 30,
              kind: "core" as const,
            })),
          }
        : { moduleId: m.id, detail: "outline" as const, lessons: [], outline: "Later." }
    }),
  }
}

/** Stores a plan as the user's version 1 without plan validation (these plans are partial on purpose). */
async function savePlanVersion(db: Awaited<ReturnType<typeof setup>>, userId: string, p: Plan, reason: string) {
  await db.insert(planVersion).values({ id: `${userId}-plan`, userId, version: 1, plan: p, reason })
}

describe("evidenceFor", () => {
  it("maps an exercise to its lesson's concepts (current plan) and a boss to the module's concepts", async () => {
    const db = await setup()
    await savePlanVersion(
      db,
      "u1",
      plan([
        { id: "ownership-1", moduleId: "ownership-borrowing", concepts: ["ownership-move", "borrowing-refs"] },
        { id: "vt-1", moduleId: "values-types", concepts: ["scalar-types"] },
      ]),
      "first",
    )
    const { id: exId } = await saveExercise(db, "u1", exerciseInput({ lessonId: "ownership-1" }), "verified")
    const at = new Date("2026-12-05T10:00:00Z")
    await db.insert(xpEvent).values([
      { id: "x1", userId: "u1", amount: 35, reason: "exercise passed first try", ref: `exercise:${exId}`, createdAt: at, detail: "first-try" },
      { id: "x2", userId: "u1", amount: 150, reason: "boss passed", ref: "boss:ownership-borrowing", createdAt: at, detail: "passed" },
      { id: "x3", userId: "u1", amount: 10, reason: "check question", ref: "check:vt-1:1", createdAt: at },
    ])
    const evidence = await evidenceFor(db, "u1")
    const exercise = evidence.filter((e) => e.kind === "exercise")
    expect(exercise.map((e) => e.conceptId).sort()).toEqual(["borrowing-refs", "ownership-move"])
    expect(exercise.every((e) => e.weight === 1 && e.at.getTime() === at.getTime())).toBe(true)
    const boss = evidence.filter((e) => e.kind === "boss")
    expect(boss.map((e) => e.conceptId).sort()).toEqual(ownership.concepts.map((c) => c.id).sort())
    expect(boss.every((e) => e.weight === 1)).toBe(true)
    expect(evidence.filter((e) => e.kind === "check")).toEqual([
      { conceptId: "scalar-types", weight: 0.4, at, kind: "check" },
    ])
  })

  it("weights exercises by detail, falling back to the amount for old rows", async () => {
    const db = await setup()
    await savePlanVersion(db, "u1", plan([{ id: "l1", moduleId: "values-types", concepts: ["scalar-types"] }]), "first")
    const ids: string[] = []
    for (let i = 0; i < 8; i++) ids.push((await saveExercise(db, "u1", exerciseInput({ lessonId: "l1" }), "verified")).id)
    const rows: [number, XpDetail | null][] = [
      [35, "first-try"],
      [25, "passed"],
      [12, "final-hint"],
      [0, "solution-shown"],
      [35, null], // old rows: amount decides
      [25, null],
      [17, null],
      [0, null],
    ]
    await db.insert(xpEvent).values(
      rows.map(([amount, detail], i) => ({ id: `x${i}`, userId: "u1", amount, reason: "r", ref: `exercise:${ids[i]}`, detail })),
    )
    const weights = (await evidenceFor(db, "u1")).map((e) => e.weight).sort()
    expect(weights).toEqual([1, 0.8, 0.5, 0.2, 1, 0.8, 0.5, 0.2].sort())
  })

  it("a boss passed after its solution was shown still weighs 0.2", async () => {
    const db = await setup()
    await db.insert(xpEvent).values([
      { id: "x1", userId: "u1", amount: 0, reason: "r", ref: "boss:ownership-borrowing", detail: "passed-after-solution" },
    ])
    const weights = (await evidenceFor(db, "u1")).map((e) => e.weight)
    expect(weights.length).toBe(ownership.concepts.length)
    expect(weights.every((w) => w === 0.2)).toBe(true)
  })

  it("a lesson no longer in the plan credits nothing; counted reviews only", async () => {
    const db = await setup()
    await savePlanVersion(db, "u1", plan([{ id: "l1", moduleId: "values-types", concepts: ["scalar-types"] }]), "first")
    await db.insert(xpEvent).values([{ id: "x1", userId: "u1", amount: 10, reason: "r", ref: "check:gone-lesson:1" }])
    const at = new Date("2026-12-05T10:00:00Z")
    await db.insert(reviewEvent).values([
      { id: "r1", userId: "u1", conceptId: "slices", correct: true, counted: true, createdAt: at },
      { id: "r2", userId: "u1", conceptId: "slices", correct: false, counted: true, createdAt: at },
      { id: "r3", userId: "u1", conceptId: "slices", correct: true, counted: false, createdAt: at },
    ])
    expect(await evidenceFor(db, "u1")).toEqual([
      { conceptId: "slices", weight: 0.6, at, kind: "review" },
      { conceptId: "slices", weight: -0.3, at, kind: "review" },
    ])
  })

  it("ignores other users' rows", async () => {
    const db = await setup()
    const lessons = [{ id: "ownership-1", moduleId: "ownership-borrowing", concepts: ["ownership-move"] }]
    await savePlanVersion(db, "u1", plan(lessons), "first")
    await savePlanVersion(db, "u2", plan(lessons), "first")
    const { id: theirs } = await saveExercise(db, "u2", exerciseInput(), "verified")
    await db.insert(xpEvent).values([
      { id: "x1", userId: "u2", amount: 35, reason: "r", ref: `exercise:${theirs}` },
      { id: "x2", userId: "u2", amount: 150, reason: "r", ref: "boss:ownership-borrowing" },
      { id: "x3", userId: "u2", amount: 10, reason: "r", ref: "check:ownership-1:1" },
      // u1's ref naming u2's exercise must not resolve through u2's row.
      { id: "x4", userId: "u1", amount: 35, reason: "r", ref: `exercise:${theirs}` },
    ])
    await db.insert(reviewEvent).values([{ id: "r1", userId: "u2", conceptId: "slices", correct: true, counted: true }])
    expect(await evidenceFor(db, "u1")).toEqual([])
    expect((await evidenceFor(db, "u2")).length).toBeGreaterThan(0)
  })

  it("conceptMastery reads the evidence and applies masteryFrom", async () => {
    const db = await setup()
    await db.insert(xpEvent).values([
      { id: "x1", userId: "u1", amount: 160, reason: "r", ref: "boss:ownership-borrowing", createdAt: ago(7), detail: "first-try" },
    ])
    const map = await conceptMastery(db, "u1", NOW)
    expect(map.get("ownership-move")).toMatchObject({ mastery: 50, state: "fading" })
    expect(moduleMastery(map, backbone).get("ownership-borrowing")).toBe(50)
  })
})

describe("unlockedFrom", () => {
  const ids = backbone.modules.map((m) => m.id)
  it("module 1 is always unlocked; module N once boss N-1 is beaten", () => {
    expect(unlockedFrom(new Set(), backbone)).toEqual([ids[0]])
    expect(unlockedFrom(new Set([ids[0]]), backbone)).toEqual([ids[0], ids[1]])
    expect(unlockedFrom(new Set([ids[1]]), backbone)).toEqual([ids[0], ids[2]])
  })
})
