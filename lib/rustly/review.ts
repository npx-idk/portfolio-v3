import { randomUUID } from "node:crypto"
import { loadBackbone, type Backbone } from "./backbone"
import type { Db } from "./db/client"
import { reviewEvent } from "./db/schema"
import { conceptMastery, MASTERED, masteryOf, unlockedModules, type ConceptMastery } from "./mastery"

export const REVIEW_SET_SIZE = 5
export const NOTHING_DUE = "Nothing is due for review."
export const MODULE_LOCKED = "That concept's module isn't unlocked yet."

export type DueConcept = { conceptId: string; title: string; moduleId: string; mastery: number }

/**
 * Concepts of unlocked modules that are started or fading and below 80%,
 * lowest mastery first (ties in backbone order), at most `limit`.
 */
export function dueConcepts(
  map: Map<string, ConceptMastery>,
  backbone: Backbone,
  unlockedModuleIds: Iterable<string>,
  limit = REVIEW_SET_SIZE,
): DueConcept[] {
  const unlocked = new Set(unlockedModuleIds)
  const due: DueConcept[] = []
  for (const m of backbone.modules) {
    if (!unlocked.has(m.id)) continue
    for (const c of m.concepts) {
      const { mastery, state } = masteryOf(map, c.id)
      if ((state === "started" || state === "fading") && mastery < MASTERED) {
        due.push({ conceptId: c.id, title: c.title, moduleId: m.id, mastery })
      }
    }
  }
  return due.sort((a, b) => a.mastery - b.mastery).slice(0, limit)
}

/** The learner's due concepts right now. */
export async function reviewSet(db: Db, userId: string, now = new Date(), backbone: Backbone = loadBackbone()) {
  const [map, unlocked] = await Promise.all([
    conceptMastery(db, userId, now, backbone),
    unlockedModules(db, userId, backbone),
  ])
  return dueConcepts(map, backbone, unlocked)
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
