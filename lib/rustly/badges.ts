import { and, asc, eq, gt, inArray, ne, or, sql } from "drizzle-orm"
import { loadBackbone, type Backbone } from "./backbone"
import type { Db } from "./db/client"
import { attempt, codeReview, exercise, xpEvent } from "./db/schema"
import { computeStreak } from "./streak"
import { passDays } from "./xp"

export type Badge = {
  id: "first-compile" | "zero-clones" | "clippy-clean" | "seven-day-streak"
  name: string
  earnedAt: Date | null
}

/** A line starting with "warning:" once trimmed. */
const hasWarningLine = (raw: string) => raw.split("\n").some((l) => l.trim().startsWith("warning:"))

/** UTC midnight of the day on which the first 7-day streak was reached, or null. */
function streakEarnedAt(days: string[]): Date | null {
  for (let i = 6; i < days.length; i++) {
    if (computeStreak(days.slice(0, i + 1), days[i]).best >= 7) return new Date(`${days[i]}T00:00:00Z`)
  }
  return null
}

/** The module from which a 0-clone review earns "Zero clones" (module 4). */
const ZERO_CLONES_FROM = "ownership-borrowing"

/**
 * When "Zero clones" was earned: the earliest 0-clone code review of one of
 * the user's exercises in module 4 or later (backbone order) that has a
 * positive XP event (exercise:<id>, or boss:<module> for a boss exercise).
 */
async function zeroClonesEarnedAt(db: Db, userId: string, backbone: Backbone): Promise<Date | null> {
  const from = backbone.modules.findIndex((m) => m.id === ZERO_CLONES_FROM)
  const modules = backbone.modules.slice(from === -1 ? backbone.modules.length : from).map((m) => m.id)
  if (modules.length === 0) return null
  const [row] = await db
    .select({ at: codeReview.createdAt })
    .from(codeReview)
    .innerJoin(exercise, and(eq(exercise.id, codeReview.exerciseId), eq(exercise.userId, userId)))
    .innerJoin(
      xpEvent,
      and(
        eq(xpEvent.userId, userId),
        gt(xpEvent.amount, 0),
        or(
          eq(xpEvent.ref, sql`'exercise:' || ${exercise.id}`),
          and(eq(exercise.kind, "boss"), eq(xpEvent.ref, sql`'boss:' || ${exercise.moduleId}`)),
        ),
      ),
    )
    .where(and(eq(codeReview.userId, userId), eq(codeReview.clones, 0), inArray(exercise.moduleId, modules)))
    .orderBy(asc(codeReview.createdAt))
    .limit(1)
  return row?.at ?? null
}

/**
 * The four fixed badges, derived on read from attempts and pass days. earnedAt
 * is when the learner first qualified, or null.
 */
export async function badges(
  db: Db,
  userId: string,
  now: Date = new Date(),
  backbone: Backbone = loadBackbone(),
): Promise<Badge[]> {
  void now
  const [firstCompile, attempts, days, zeroClones] = await Promise.all([
    db
      .select({ at: attempt.createdAt })
      .from(attempt)
      .where(and(eq(attempt.userId, userId), ne(attempt.status, "compile_error")))
      .orderBy(asc(attempt.createdAt))
      .limit(1),
    db
      .select({ at: attempt.createdAt, raw: attempt.raw })
      .from(attempt)
      .where(and(eq(attempt.userId, userId), eq(attempt.status, "pass")))
      .orderBy(asc(attempt.createdAt)),
    passDays(db, userId),
    zeroClonesEarnedAt(db, userId, backbone),
  ])
  const clippy = attempts.find((a) => a.raw && /clippy/i.test(a.raw) && !hasWarningLine(a.raw))
  return [
    { id: "first-compile", name: "First compile", earnedAt: firstCompile[0]?.at ?? null },
    { id: "zero-clones", name: "Zero clones", earnedAt: zeroClones },
    { id: "clippy-clean", name: "Clippy clean", earnedAt: clippy?.at ?? null },
    { id: "seven-day-streak", name: "7-day streak", earnedAt: streakEarnedAt(days) },
  ]
}
