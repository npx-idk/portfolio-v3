import { and, eq } from "drizzle-orm"
import { describe, expect, it } from "vitest"
import { loadBackbone } from "./backbone"
import { createTestDb } from "./db/client"
import { reviewEvent, user, xpEvent } from "./db/schema"
import { conceptMastery, masteryOf, unlockedModules, type ConceptMastery } from "./mastery"
import { dueConcepts, recordReview } from "./review"

const backbone = loadBackbone()
const NOW = new Date("2026-12-06T12:00:00Z")
const DAY = 86_400_000
const ago = (days: number) => new Date(NOW.getTime() - days * DAY)
const [m1, m2, m3, m4] = backbone.modules

async function setup() {
  const db = await createTestDb()
  await db.insert(user).values([
    { id: "u1", name: "U", email: "u@example.com" },
    { id: "u2", name: "V", email: "v@example.com" },
  ])
  return db
}

const cm = (conceptId: string, mastery: number, state: ConceptMastery["state"]): [string, ConceptMastery] => [
  conceptId,
  { conceptId, mastery, state, lastAt: NOW, halfLifeDays: 7 },
]

describe("unlockedModules", () => {
  it("module 1 is always unlocked; module N needs a positive boss:<module N-1> xp_event", async () => {
    const db = await setup()
    expect(await unlockedModules(db, "u1", backbone)).toEqual([m1.id])
    await db.insert(xpEvent).values([
      { id: "x1", userId: "u1", amount: 150, reason: "boss", ref: `boss:${m1.id}` },
      // A 0-amount boss row (solution shown) does not unlock.
      { id: "x2", userId: "u1", amount: 0, reason: "boss", ref: `boss:${m2.id}` },
      // Another user's boss doesn't count.
      { id: "x3", userId: "u2", amount: 150, reason: "boss", ref: `boss:${m3.id}` },
    ])
    expect(await unlockedModules(db, "u1", backbone)).toEqual([m1.id, m2.id])
    expect(await unlockedModules(db, "u2", backbone)).toEqual([m1.id, m4.id])
  })
})

describe("dueConcepts", () => {
  it("orders started and fading concepts below 80 by mastery, skipping new, mastered and locked ones", () => {
    const [a, b, c] = m1.concepts
    const [d] = m2.concepts
    const [e, f] = m3.concepts
    const map = new Map([
      cm(a.id, 60, "fading"),
      cm(b.id, 20, "started"),
      cm(c.id, 90, "mastered"),
      cm(d.id, 40, "fading"),
      cm(e.id, 5, "fading"), // locked module
      cm(f.id, 0, "new"),
    ])
    expect(dueConcepts(map, backbone, [m1.id, m2.id])).toEqual([
      { conceptId: b.id, title: b.title, moduleId: m1.id, mastery: 20 },
      { conceptId: d.id, title: d.title, moduleId: m2.id, mastery: 40 },
      { conceptId: a.id, title: a.title, moduleId: m1.id, mastery: 60 },
    ])
    expect(dueConcepts(map, backbone, [m1.id, m2.id], 2).map((x) => x.conceptId)).toEqual([b.id, d.id])
    expect(dueConcepts(new Map(), backbone, [m1.id])).toEqual([])
  })
})

describe("recordReview", () => {
  const concept = m1.concepts[0].id

  it("counts one review per concept per UTC day; a second the same day is stored uncounted and changes nothing", async () => {
    const db = await setup()
    await db.insert(xpEvent).values([
      { id: "x1", userId: "u1", amount: 150, reason: "boss", ref: `boss:${m1.id}`, createdAt: ago(7), detail: "first-try" },
    ])
    expect(masteryOf(await conceptMastery(db, "u1", NOW, backbone), concept)).toMatchObject({ mastery: 50, halfLifeDays: 7 })

    const first = await recordReview(db, "u1", { conceptId: concept, correct: true }, NOW)
    expect(first).toMatchObject({ counted: true })
    const after = masteryOf(await conceptMastery(db, "u1", NOW, backbone), concept)
    expect(after.halfLifeDays).toBe(14)
    expect(first).toEqual({ counted: true, mastery: after.mastery })

    const later = new Date(NOW.getTime() + 60_000)
    const second = await recordReview(db, "u1", { conceptId: concept, correct: true }, later)
    const wrong = await recordReview(db, "u1", { conceptId: concept, correct: false }, later)
    expect(second).toMatchObject({ counted: false })
    expect(wrong).toMatchObject({ counted: false })
    const still = masteryOf(await conceptMastery(db, "u1", later, backbone), concept)
    expect(still.halfLifeDays).toBe(14)
    expect(second).toEqual({ counted: false, mastery: still.mastery })

    const rows = await db.select().from(reviewEvent).where(eq(reviewEvent.userId, "u1"))
    expect(rows.map((r) => r.counted).sort()).toEqual([false, false, true])

    // The next UTC day counts again.
    const tomorrow = new Date("2026-12-07T00:00:01Z")
    expect(await recordReview(db, "u1", { conceptId: concept, correct: false }, tomorrow)).toMatchObject({ counted: true })
  })

  it("a wrong review counts too, and other concepts and users have their own day", async () => {
    const db = await setup()
    expect(await recordReview(db, "u1", { conceptId: concept, correct: false }, NOW)).toMatchObject({ counted: true })
    expect(await recordReview(db, "u1", { conceptId: m1.concepts[1].id, correct: true }, NOW)).toMatchObject({ counted: true })
    expect(await recordReview(db, "u2", { conceptId: concept, correct: true }, NOW)).toMatchObject({ counted: true })
    const counted = await db
      .select()
      .from(reviewEvent)
      .where(and(eq(reviewEvent.userId, "u1"), eq(reviewEvent.counted, true)))
    expect(counted).toHaveLength(2)
  })

  it("refuses an unknown concept and a concept in a locked module, storing nothing", async () => {
    const db = await setup()
    expect(await recordReview(db, "u1", { conceptId: "nope", correct: true }, NOW)).toEqual({
      error: 'Unknown concept "nope": use a concept id from startReview.',
    })
    expect(await recordReview(db, "u1", { conceptId: m2.concepts[0].id, correct: true }, NOW)).toEqual({
      error: "That concept's module isn't unlocked yet.",
    })
    expect(await db.select().from(reviewEvent)).toEqual([])
  })
})
