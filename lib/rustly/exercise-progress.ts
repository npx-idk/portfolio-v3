import { and, desc, eq, sql } from "drizzle-orm"
import type { CargoResult } from "./cargo-output"
import type { Db } from "./db/client"
import { attempt, exercise } from "./db/schema"
import { exerciseDir } from "./exercises"

/** The chat rail's "Exercise in progress" card. */
export type ExerciseInProgress = {
  /** "04-ownership-02" */
  dir: string
  title: string
  /** The starter's first pub fn line, e.g. "fn longest_word(s: &str) -> &str". */
  signature: string | null
  /** The last paste since the exercise was created, if any. */
  attempt: { tests: { passed: number; total: number } | null; status: "pass" | "fail" | "compile_error"; ago: string } | null
}

export const TEST_SEGMENTS = 5

/** The first `pub fn` line of the starter files (never the tests), without `pub` and the opening brace. */
export function starterSignature(files: Record<string, string>): string | null {
  const names = Object.keys(files)
    .filter((n) => n.endsWith(".rs") && !n.startsWith("tests/"))
    .sort((a, b) => (a === "src/lib.rs" ? -1 : b === "src/lib.rs" ? 1 : a.localeCompare(b)))
  for (const name of names) {
    for (const raw of files[name].split("\n")) {
      const line = raw.trim()
      if (/^pub\s+fn\s/.test(line)) return line.replace(/^pub\s+/, "").replace(/\s*\{.*$/, "").trim()
    }
  }
  return null
}

/** passed/total scaled to 5 segments; all 5 only when every test passed. */
export function testSegments(passed: number, total: number, segments = TEST_SEGMENTS): number {
  if (total <= 0) return 0
  if (passed >= total) return segments
  return Math.max(0, Math.min(segments - 1, Math.round((passed / total) * segments)))
}

function isCargoResult(v: unknown): v is CargoResult {
  return !!v && typeof v === "object" && "passed" in v && "failed" in v && "kind" in v
}

/** Tests passed and run in a saved attempt summary; null when no tests ran. */
export function attemptTests(summary: unknown): { passed: number; total: number } | null {
  if (!isCargoResult(summary)) return null
  const total = summary.passed + summary.failed
  return total > 0 ? { passed: summary.passed, total } : null
}

/** "4m ago", "2h ago", "3d ago": short, so the rail's footer fits one line. */
export function agoLabel(ms: number): string {
  const min = Math.floor(ms / 60_000)
  if (min < 1) return "just now"
  if (min < 60) return `${min}m ago`
  const h = Math.floor(min / 60)
  if (h < 48) return `${h}h ago`
  return `${Math.floor(h / 24)}d ago`
}

/**
 * The newest exercise created in this module's thread, with the last paste in
 * its window: from its created_at up to the learner's next exercise (any
 * module), the same window recordResult reads. Null when the module has none.
 */
export async function exerciseInProgress(
  db: Db,
  userId: string,
  moduleId: string,
  now: Date = new Date(),
): Promise<ExerciseInProgress | null> {
  const [ex] = await db
    .select({
      id: exercise.id,
      number: exercise.number,
      slug: exercise.slug,
      title: exercise.title,
      files: exercise.files,
    })
    .from(exercise)
    .where(and(eq(exercise.userId, userId), eq(exercise.moduleId, moduleId)))
    .orderBy(desc(exercise.createdAt), desc(exercise.id))
    .limit(1)
  if (!ex) return null

  // Both bounds stay in SQL (Neon keeps microseconds), as in recordResult.
  const start = sql`(select e.created_at from ${exercise} e where e.id = ${ex.id} and e.user_id = ${userId})`
  const next = sql`(select n.created_at from ${exercise} n
    where n.user_id = ${userId} and n.id <> ${ex.id}
      and (n.created_at, n.id) > (select e.created_at, e.id from ${exercise} e where e.id = ${ex.id})
    order by n.created_at, n.id limit 1)`
  const [last] = await db
    .select({ status: attempt.status, summary: attempt.summary, at: attempt.createdAt })
    .from(attempt)
    .where(
      and(
        eq(attempt.userId, userId),
        sql`${attempt.createdAt} >= ${start}`,
        sql`${attempt.createdAt} < coalesce(${next}, 'infinity'::timestamptz)`,
      ),
    )
    .orderBy(desc(attempt.createdAt), desc(attempt.id))
    .limit(1)

  return {
    dir: exerciseDir(ex.number, ex.slug),
    title: ex.title,
    signature: starterSignature(ex.files),
    attempt: last
      ? {
          tests: attemptTests(last.summary),
          status: last.status,
          ago: agoLabel(now.getTime() - new Date(last.at).getTime()),
        }
      : null,
  }
}
