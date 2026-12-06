import { randomUUID } from "node:crypto"
import { and, asc, eq, gt, or, sql } from "drizzle-orm"
import { z } from "zod"
import type { Db } from "./db/client"
import { attempt, exercise, hintEvent, xpEvent } from "./db/schema"
import { getExercise } from "./exercises"
import { getCurrentPlan } from "./plan"
import { computeStreak, type Streak } from "./streak"
import { resultLabel, type ResultKind } from "./xp-label"

export { resultLabel, type ResultKind }

export const LEVELS: string[] = [
  "Rookie Crab",
  "Hatchling",
  "Shell Scout",
  "Cargo Cadet",
  "Match Maker",
  "Trait Tamer",
  "Borrow Checker Whisperer",
  "Ferris Knight",
]

/**
 * Level floors: L1 at 0, L2 at 100, then each gap is the previous (rounded)
 * gap x1.4, rounded to the nearest 10: 0, 100, 240, 440, 720, 1110, 1660, 2430.
 */
export const LEVEL_FLOORS: number[] = (() => {
  const floors = [0, 100]
  let gap = 100
  while (floors.length < LEVELS.length) {
    gap = Math.round((gap * 1.4) / 10) * 10
    floors.push(floors[floors.length - 1] + gap)
  }
  return floors
})()

export type Level = { level: number; name: string; floor: number; next: number | null }

export function levelFor(totalXp: number): Level {
  let i = 0
  while (i + 1 < LEVEL_FLOORS.length && totalXp >= LEVEL_FLOORS[i + 1]) i++
  return { level: i + 1, name: LEVELS[i], floor: LEVEL_FLOORS[i], next: LEVEL_FLOORS[i + 1] ?? null }
}

const BASE_XP: Record<ResultKind, number> = { check: 10, exercise: 25, boss: 150 }
const FIRST_TRY_BONUS = 10

/** Spec: check +10, exercise +25, boss +150, first try +10 (not checks), -50% (rounded down) after the final hint, 0 if the solution was shown. */
export function xpFor(result: {
  kind: ResultKind
  passed: boolean
  firstTry: boolean
  finalHintUsed: boolean
  solutionShown: boolean
}): number {
  if (!result.passed || result.solutionShown) return 0
  let xp = BASE_XP[result.kind]
  if (result.kind !== "check" && result.firstTry) xp += FIRST_TRY_BONUS
  if (result.finalHintUsed) xp = Math.floor(xp / 2)
  return xp
}

/**
 * How an exercise or boss was passed; stored on xp_event.detail for mastery weights.
 * "passed-after-solution": a boss whose solution was shown and that was later
 * passed. It still pays 0 XP, but it unlocks the next module.
 */
export type XpDetail = "first-try" | "passed" | "final-hint" | "solution-shown" | "passed-after-solution"

/** Insert ... on conflict (user_id, ref) do nothing: each ref earns XP once. */
export async function awardXp(
  db: Db,
  userId: string,
  { amount, reason, ref, detail = null }: { amount: number; reason: string; ref: string; detail?: XpDetail | null },
): Promise<{ awarded: boolean }> {
  const rows = await db
    .insert(xpEvent)
    .values({ id: randomUUID(), userId, amount, reason, ref, detail })
    .onConflictDoNothing({ target: [xpEvent.userId, xpEvent.ref] })
    .returning({ id: xpEvent.id })
  return { awarded: rows.length > 0 }
}

export async function totalXp(db: Db, userId: string): Promise<number> {
  const [row] = await db
    .select({ total: sql<number>`coalesce(sum(${xpEvent.amount}), 0)::int` })
    .from(xpEvent)
    .where(eq(xpEvent.userId, userId))
  return Number(row?.total ?? 0)
}

/** For the dashboard: exercise and boss passes that earned XP, and first-try passes. */
export async function xpStats(db: Db, userId: string): Promise<{ exercisesPassed: number; firstTryPasses: number }> {
  const passedSql = sql`${xpEvent.amount} > 0 and (${xpEvent.ref} like 'exercise:%' or ${xpEvent.ref} like 'boss:%')`
  const [row] = await db
    .select({
      passed: sql<number>`count(*) filter (where ${passedSql})::int`,
      firstTry: sql<number>`count(*) filter (where ${passedSql} and ${xpEvent.detail} = 'first-try')::int`,
    })
    .from(xpEvent)
    .where(eq(xpEvent.userId, userId))
  return { exercisesPassed: Number(row?.passed ?? 0), firstTryPasses: Number(row?.firstTry ?? 0) }
}

/** Distinct UTC days (yyyy-mm-dd, ascending) with an exercise or boss pass that earned XP. */
export async function passDays(db: Db, userId: string): Promise<string[]> {
  const day = sql<string>`to_char(${xpEvent.createdAt} at time zone 'UTC', 'YYYY-MM-DD')`
  const rows = await db
    .selectDistinct({ day })
    .from(xpEvent)
    .where(
      and(
        eq(xpEvent.userId, userId),
        gt(xpEvent.amount, 0),
        or(sql`${xpEvent.ref} like 'exercise:%'`, sql`${xpEvent.ref} like 'boss:%'`),
      ),
    )
    .orderBy(day)
  return rows.map((r) => r.day)
}

// --- recordResult ---

export const RecordResultInputSchema = z.object({
  kind: z.enum(["check", "exercise", "boss"]),
  passed: z.boolean().describe("Checks only: was the answer right. For exercises the server reads the pasted output."),
  firstTry: z.boolean().describe("Checks only. For exercises the server reads the pasted output."),
  exerciseId: z.string().min(1).optional().describe("Required for exercise and boss: the id from createExercise"),
  lessonId: z.string().min(1).optional().describe("Required for check: the lesson id from the plan"),
  evidence: z.string().min(1).describe("What shows it: e.g. tests 5/5, or the learner's answer in a few words"),
  solutionShown: z.boolean().describe('True if you showed the solution ("show me the solution") for this exercise'),
})
export type RecordResultInput = z.infer<typeof RecordResultInputSchema>

export type RecordResultOutput =
  | { awarded: false; xp: 0; reason: string }
  | {
      awarded: boolean
      xp: number
      reason?: string
      kind: ResultKind
      firstTry: boolean
      finalHintUsed: boolean
      total: number
      level: Level
      streak: Streak
    }

export const NO_PASSING_OUTPUT = "No passing cargo output pasted since this exercise was created."
export const CHECK_LIMIT = "check XP limit for this lesson reached"
export const MAX_CHECKS_PER_LESSON = 3

const no = (reason: string) => ({ awarded: false as const, xp: 0 as const, reason })

export const SOLUTION_SHOWN = "The solution was shown, so this exercise earns no XP."

/** Total, level and streak after a write. */
async function standing(db: Db, userId: string, now: Date) {
  const total = await totalXp(db, userId)
  return {
    total,
    level: levelFor(total),
    streak: computeStreak(await passDays(db, userId), now.toISOString().slice(0, 10)),
  }
}

/**
 * XP comes from evidence, not the model's word. For an exercise or boss the
 * server reads the attempt table and ignores the model's passed/firstTry.
 * The evidence window is the learner's attempts from this exercise's
 * created_at up to (not including) the created_at of their next exercise, of
 * any lesson; exercises with the same created_at are ordered by id, so
 * windows never overlap. Both bounds are computed in SQL (Neon keeps
 * microseconds; a JS Date would not). Oldest first: passed = the latest
 * passed, firstTry = the first passed. Limitation: attempts are matched by
 * time only, not by exercise or lesson: this holds because one exercise is
 * active at a time, and a newer exercise closes the older one's window; an
 * output pasted for something else inside the window counts. A shown
 * solution records a 0-XP row under the exercise's ref at once, so no later
 * call can pay for it.
 * The exercise row decides exercise vs boss. Checks are judged by the model
 * but capped at 3 per lesson (refs check:<lessonId>:1..3).
 */
export async function recordResult(
  db: Db,
  userId: string,
  input: RecordResultInput,
  now: Date = new Date(),
): Promise<RecordResultOutput> {
  if (input.kind === "check") return recordCheck(db, userId, input, now)

  if (!input.exerciseId) return no("An exercise result needs the exerciseId from createExercise.")
  const ex = await getExercise(db, userId, input.exerciseId)
  if (!ex) return no("No such exercise for this learner.")
  const kind: ResultKind = ex.kind === "boss" ? "boss" : "exercise"
  // A module's boss pays once, however many boss exercises it gets.
  const ref = kind === "boss" && ex.moduleId ? `boss:${ex.moduleId}` : `${kind}:${ex.id}`

  if (input.solutionShown) {
    await awardXp(db, userId, { amount: 0, reason: `${kind} · solution shown`, ref, detail: "solution-shown" })
    return {
      awarded: false,
      xp: 0,
      reason: SOLUTION_SHOWN,
      kind,
      firstTry: false,
      finalHintUsed: false,
      ...(await standing(db, userId, now)),
    }
  }

  // Both bounds stay in SQL: Neon stores microseconds, a JS Date keeps only
  // milliseconds, so a round-tripped created_at would sort before its own row.
  const start = sql`(select e.created_at from ${exercise} e where e.id = ${ex.id} and e.user_id = ${userId})`
  const next = sql`(select n.created_at from ${exercise} n
    where n.user_id = ${userId} and n.id <> ${ex.id}
      and (n.created_at, n.id) > (select e.created_at, e.id from ${exercise} e where e.id = ${ex.id})
    order by n.created_at, n.id limit 1)`
  const attempts = await db
    .select({ status: attempt.status })
    .from(attempt)
    .where(
      and(
        eq(attempt.userId, userId),
        sql`${attempt.createdAt} >= ${start}`,
        sql`${attempt.createdAt} < coalesce(${next}, 'infinity'::timestamptz)`,
      ),
    )
    .orderBy(asc(attempt.createdAt), asc(attempt.id))
  if (attempts.length === 0 || attempts[attempts.length - 1].status !== "pass") return no(NO_PASSING_OUTPUT)
  const firstTry = attempts[0].status === "pass"
  const [final] = await db
    .select({ id: hintEvent.id })
    .from(hintEvent)
    .where(and(eq(hintEvent.userId, userId), eq(hintEvent.exerciseId, ex.id), eq(hintEvent.level, 3)))
    .limit(1)
  const finalHintUsed = !!final
  if (kind === "boss") {
    // A shown boss solution blocks XP for good, but a real pass afterwards
    // still unlocks the next module: one UPDATE scoped by user and ref.
    const upgraded = await db
      .update(xpEvent)
      .set({ detail: "passed-after-solution" })
      .where(and(eq(xpEvent.userId, userId), eq(xpEvent.ref, ref), eq(xpEvent.detail, "solution-shown")))
      .returning({ id: xpEvent.id })
    if (upgraded.length) {
      return {
        awarded: false,
        xp: 0,
        reason: `${SOLUTION_SHOWN} The pass still unlocks the next module.`,
        kind,
        firstTry,
        finalHintUsed,
        ...(await standing(db, userId, now)),
      }
    }
  }
  const amount = xpFor({ kind, passed: true, firstTry, finalHintUsed, solutionShown: false })
  const detail: XpDetail = finalHintUsed ? "final-hint" : firstTry ? "first-try" : "passed"
  const { awarded } = await awardXp(db, userId, { amount, reason: resultLabel(kind, firstTry, finalHintUsed), ref, detail })
  const after = { kind, firstTry, finalHintUsed, ...(await standing(db, userId, now)) }
  return awarded
    ? { ...after, awarded: true, xp: amount }
    : { ...after, awarded: false, xp: 0, reason: "XP for this exercise was already recorded." }
}

async function recordCheck(db: Db, userId: string, input: RecordResultInput, now: Date): Promise<RecordResultOutput> {
  if (!input.lessonId) return no("A check needs the lessonId from the plan.")
  const current = await getCurrentPlan(db, userId)
  const inPlan = current?.plan.modules.some((m) => m.lessons.some((l) => l.id === input.lessonId))
  if (!inPlan) return no(`Lesson "${input.lessonId}" is not in the learner's current plan.`)
  if (!input.passed) return no("The answer wasn't right yet.")
  const prefix = `check:${input.lessonId}:`
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(xpEvent)
    .where(and(eq(xpEvent.userId, userId), sql`left(${xpEvent.ref}, ${prefix.length}) = ${prefix}`))
  const n = Number(row?.n ?? 0) + 1
  if (n > MAX_CHECKS_PER_LESSON) return no(CHECK_LIMIT)
  const amount = xpFor({ kind: "check", passed: true, firstTry: input.firstTry, finalHintUsed: false, solutionShown: false })
  const reason = `${resultLabel("check", input.firstTry, false)} · ${input.evidence.slice(0, 200)}`
  const { awarded } = await awardXp(db, userId, { amount, reason, ref: `${prefix}${n}` })
  const after = { kind: "check" as const, firstTry: input.firstTry, finalHintUsed: false, ...(await standing(db, userId, now)) }
  return awarded
    ? { ...after, awarded: true, xp: amount }
    : { ...after, awarded: false, xp: 0, reason: "That check was just recorded." }
}
