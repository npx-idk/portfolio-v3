import { and, asc, eq, ne } from "drizzle-orm"
import type { Db } from "./db/client"
import { attempt } from "./db/schema"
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

/**
 * The four fixed badges, derived on read from attempts and pass days. earnedAt
 * is when the learner first qualified, or null.
 */
export async function badges(db: Db, userId: string, now: Date = new Date()): Promise<Badge[]> {
  void now
  const [firstCompile, attempts, days] = await Promise.all([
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
  ])
  const clippy = attempts.find((a) => a.raw && /clippy/i.test(a.raw) && !hasWarningLine(a.raw))
  return [
    { id: "first-compile", name: "First compile", earnedAt: firstCompile[0]?.at ?? null },
    // Task 4 wires this in, once code reviews are stored.
    { id: "zero-clones", name: "Zero clones", earnedAt: null },
    { id: "clippy-clean", name: "Clippy clean", earnedAt: clippy?.at ?? null },
    { id: "seven-day-streak", name: "7-day streak", earnedAt: streakEarnedAt(days) },
  ]
}
