import { randomUUID } from "node:crypto"
import { and, eq } from "drizzle-orm"
import { loadBackbone, type Backbone } from "./backbone"
import type { Db } from "./db/client"
import { lessonProgress, reviewEvent } from "./db/schema"
import { conceptMastery, MASTERED, masteryOf, unlockedModules, type ConceptMastery } from "./mastery"
import { getCurrentPlan, type Plan } from "./plan"

export const REVIEW_SET_SIZE = 5
export const NOTHING_DUE = "Nothing is due for review."
export const MODULE_LOCKED = "That concept's module isn't unlocked yet."

export type DueConcept = { conceptId: string; title: string; moduleId: string; mastery: number }

/**
 * What the learner has already been through, for concepts with no evidence:
 * - positionModuleId: the module of their current position (first lesson not done), or null;
 * - doneLessonConcepts: the concepts listed by done lessons of the current plan.
 */
export type ReviewSeen = { positionModuleId: string | null; doneLessonConcepts: Set<string> }

/** Pure: ReviewSeen from the current plan and the ids of the learner's done lessons. */
export function seenFrom(plan: Plan | null, doneLessonIds: Set<string>): ReviewSeen {
  let positionModuleId: string | null = null
  const doneLessonConcepts = new Set<string>()
  for (const m of plan?.modules ?? []) {
    for (const l of m.lessons) {
      if (doneLessonIds.has(l.id)) for (const c of l.concepts) doneLessonConcepts.add(c)
      else positionModuleId ??= m.moduleId
    }
  }
  return { positionModuleId, doneLessonConcepts }
}

/** The learner's ReviewSeen; pass the current plan when the caller already has it. */
export async function reviewSeen(db: Db, userId: string, plan?: Plan | null): Promise<ReviewSeen> {
  const [current, rows] = await Promise.all([
    plan === undefined ? getCurrentPlan(db, userId).then((c) => c?.plan ?? null) : Promise.resolve(plan),
    db
      .select({ lessonId: lessonProgress.lessonId })
      .from(lessonProgress)
      .where(and(eq(lessonProgress.userId, userId), eq(lessonProgress.status, "done"))),
  ])
  return seenFrom(current, new Set(rows.map((r) => r.lessonId)))
}

/**
 * Concepts of unlocked modules that are due for review, at most `limit`:
 * - first, started or fading concepts below 80%, lowest mastery first;
 * - then, with `seen`, concepts still "new" (no evidence) that the learner has
 *   passed through: their module comes before the position module in backbone
 *   order, or a done lesson of the current plan lists them.
 * Ties keep backbone order.
 */
export function dueConcepts(
  map: Map<string, ConceptMastery>,
  backbone: Backbone,
  unlockedModuleIds: Iterable<string>,
  limit = REVIEW_SET_SIZE,
  seen?: ReviewSeen,
): DueConcept[] {
  const unlocked = new Set(unlockedModuleIds)
  const positionIndex = seen?.positionModuleId
    ? backbone.modules.findIndex((m) => m.id === seen.positionModuleId)
    : -1
  const due: DueConcept[] = []
  const unseen: DueConcept[] = []
  backbone.modules.forEach((m, i) => {
    if (!unlocked.has(m.id)) return
    for (const c of m.concepts) {
      const { mastery, state } = masteryOf(map, c.id)
      if ((state === "started" || state === "fading") && mastery < MASTERED) {
        due.push({ conceptId: c.id, title: c.title, moduleId: m.id, mastery })
      } else if (state === "new" && seen && (i < positionIndex || seen.doneLessonConcepts.has(c.id))) {
        unseen.push({ conceptId: c.id, title: c.title, moduleId: m.id, mastery })
      }
    }
  })
  const byMastery = (a: DueConcept, b: DueConcept) => a.mastery - b.mastery
  return [...due.sort(byMastery), ...unseen.sort(byMastery)].slice(0, limit)
}

/**
 * The learner's due concepts right now. Pass `map` and `plan` when the caller
 * already has them (the tutor route computes them once per turn).
 */
export async function reviewSet(
  db: Db,
  userId: string,
  now = new Date(),
  backbone: Backbone = loadBackbone(),
  known: { map?: Map<string, ConceptMastery>; plan?: Plan | null } = {},
  limit = REVIEW_SET_SIZE,
) {
  const [map, unlocked, seen] = await Promise.all([
    known.map ?? conceptMastery(db, userId, now, backbone),
    unlockedModules(db, userId, backbone),
    reviewSeen(db, userId, known.plan),
  ])
  return dueConcepts(map, backbone, unlocked, limit, seen)
}

/**
 * Stores one review answer. It counts (feeds mastery) only when no counted
 * review exists for this user and concept on the same UTC day; later ones are
 * stored uncounted. The counted row's id is keyed by user, concept and UTC
 * day, so two racing calls can't both count (no transaction needed).
 */
export async function recordReview(
  db: Db,
  userId: string,
  input: { conceptId: string; correct: boolean },
  now: Date = new Date(),
  backbone: Backbone = loadBackbone(),
): Promise<{ counted: boolean; mastery: number } | { error: string }> {
  const mod = backbone.modules.find((m) => m.concepts.some((c) => c.id === input.conceptId))
  if (!mod) return { error: `Unknown concept "${input.conceptId}": use a concept id from startReview.` }
  if (!(await unlockedModules(db, userId, backbone)).includes(mod.id)) return { error: MODULE_LOCKED }

  const day = now.toISOString().slice(0, 10)
  const row = { userId, conceptId: input.conceptId, correct: input.correct, createdAt: now }
  const inserted = await db
    .insert(reviewEvent)
    .values({ ...row, id: `review:${userId}:${input.conceptId}:${day}`, counted: true })
    .onConflictDoNothing()
    .returning({ id: reviewEvent.id })
  const counted = inserted.length > 0
  if (!counted) await db.insert(reviewEvent).values({ ...row, id: randomUUID(), counted: false })

  const mastery = masteryOf(await conceptMastery(db, userId, now, backbone), input.conceptId).mastery
  return { counted, mastery }
}
