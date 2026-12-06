import { randomUUID } from "node:crypto"
import { and, eq } from "drizzle-orm"
import type { Db } from "./db/client"
import { hintEvent } from "./db/schema"
import { getExercise } from "./exercises"

export type HintLevel = 1 | 2 | 3
export type HintResult =
  | { level: HintLevel; text: string; finalHint: boolean }
  | { done: true }
  | { error: string }

export const NO_SUCH_EXERCISE = "No such exercise for this learner."

/** The levels revealed so far (the ladder has no gaps: 1, then 2, then 3). */
async function revealedLevels(db: Db, userId: string, exerciseId: string): Promise<number> {
  const rows = await db
    .select({ level: hintEvent.level })
    .from(hintEvent)
    .where(and(eq(hintEvent.exerciseId, exerciseId), eq(hintEvent.userId, userId)))
  return rows.length
}

/** How many hints of this exercise the learner has seen (0 for an unknown or foreign exercise). */
export async function hintLevelsUsed(db: Db, userId: string, exerciseId: string): Promise<number> {
  return revealedLevels(db, userId, exerciseId)
}

/** The next level to reveal; null when all 3 are out, or the exercise isn't this user's. */
export async function nextHintLevel(db: Db, userId: string, exerciseId: string): Promise<HintLevel | null> {
  if (!(await getExercise(db, userId, exerciseId))) return null
  const used = await revealedLevels(db, userId, exerciseId)
  return used >= 3 ? null : ((used + 1) as HintLevel)
}

/**
 * Reveals hint `level`, which must be the next one: a call for any other level
 * gets an error naming the real next level, so a stale or parallel call can
 * never reach the last hint (which waits for the learner) without its card.
 * The insert is on-conflict-do-nothing on (exercise, level): two parallel
 * calls for the same level both get that level's hint, and none is skipped.
 */
export async function revealHint(db: Db, userId: string, exerciseId: string, level: HintLevel): Promise<HintResult> {
  const row = await getExercise(db, userId, exerciseId)
  if (!row) return { error: NO_SUCH_EXERCISE }
  const used = await revealedLevels(db, userId, exerciseId)
  if (used >= 3) return { done: true }
  const next = used + 1
  if (level !== next) return { error: `Hint ${level} isn't next for this exercise; the next is ${next}.` }
  const text = row.hints[level - 1]
  if (typeof text !== "string") return { error: "This exercise has no such hint." }
  await db
    .insert(hintEvent)
    .values({ id: randomUUID(), userId, exerciseId, level })
    .onConflictDoNothing({ target: [hintEvent.exerciseId, hintEvent.level] })
  return { level, text, finalHint: level === 3 }
}
