import { randomUUID } from "node:crypto"
import { and, asc, eq, gt, gte, or, sql } from "drizzle-orm"
import { z } from "zod"
import type { Db } from "./db/client"
import { attempt, hintEvent, xpEvent } from "./db/schema"
import { getExercise } from "./exercises"
import { getCurrentPlan } from "./plan"
import { computeStreak, type Streak } from "./streak"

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

export type ResultKind = "check" | "exercise" | "boss"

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

/** Insert ... on conflict (user_id, ref) do nothing: each ref earns XP once. */
export async function awardXp(
  db: Db,
  userId: string,
  { amount, reason, ref }: { amount: number; reason: string; ref: string },
): Promise<{ awarded: boolean }> {
  const rows = await db
    .insert(xpEvent)
    .values({ id: randomUUID(), userId, amount, reason, ref })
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

/** "exercise passed first try" */
export function resultLabel(kind: ResultKind, firstTry: boolean, finalHintUsed: boolean): string {
  if (kind === "check") return "check question"
  return [`${kind} passed${firstTry ? " first try" : ""}`, finalHintUsed ? "final hint (half XP)" : null]
    .filter(Boolean)
    .join(" · ")
}

/**
 * XP comes from evidence, not the model's word. For an exercise or boss the
 * server reads the attempt table: the learner's attempts created at or after
 * the exercise, oldest first; passed = the latest passed, firstTry = the first
 * passed. Limitation: attempts are matched by time only (not by exercise or
 * lesson), which holds because one exercise is active at a time; a pass
 * pasted for something else after this exercise was created would count.
 * The exercise row decides exercise vs boss. Checks are judged by the model
 * but capped at 3 per lesson (refs check:<lessonId>:1..3).
 */
export async function recordResult(
  db: Db,
  userId: string,
  input: RecordResultInput,
  now: Date = new Date(),
): Promise<RecordResultOutput> {
  let kind: ResultKind
  let ref: string
  let passed: boolean
  let firstTry: boolean
  let finalHintUsed = false
  let reason: string

  if (input.kind === "check") {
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
    kind = "check"
    ref = `${prefix}${n}`
    passed = true
    firstTry = input.firstTry
    reason = `check question · ${input.evidence.slice(0, 200)}`
  } else {
    if (!input.exerciseId) return no("An exercise result needs the exerciseId from createExercise.")
    const ex = await getExercise(db, userId, input.exerciseId)
    if (!ex) return no("No such exercise for this learner.")
    kind = ex.kind === "boss" ? "boss" : "exercise"
    const attempts = await db
      .select({ status: attempt.status })
      .from(attempt)
      .where(and(eq(attempt.userId, userId), gte(attempt.createdAt, ex.createdAt)))
      .orderBy(asc(attempt.createdAt), asc(attempt.id))
    if (attempts.length === 0 || attempts[attempts.length - 1].status !== "pass") return no(NO_PASSING_OUTPUT)
    passed = true
    firstTry = attempts[0].status === "pass"
    const [final] = await db
      .select({ id: hintEvent.id })
      .from(hintEvent)
      .where(and(eq(hintEvent.userId, userId), eq(hintEvent.exerciseId, ex.id), eq(hintEvent.level, 3)))
      .limit(1)
    finalHintUsed = !!final
    ref = `${kind}:${ex.id}`
    reason = input.solutionShown ? `${kind} · solution shown` : resultLabel(kind, firstTry, finalHintUsed)
  }

  const amount = xpFor({ kind, passed, firstTry, finalHintUsed, solutionShown: kind !== "check" && input.solutionShown })
  // A shown solution still records a 0-XP row under the ref: no later award for this exercise.
  const { awarded } = await awardXp(db, userId, { amount, reason, ref })
  const total = await totalXp(db, userId)
  const base = {
    kind,
    firstTry,
    finalHintUsed,
    total,
    level: levelFor(total),
    streak: computeStreak(await passDays(db, userId), now.toISOString().slice(0, 10)),
  }
  if (!awarded) {
    return { ...base, awarded: false, xp: 0, reason: kind === "check" ? "That check was just recorded." : "XP for this exercise was already recorded." }
  }
  if (amount === 0) return { ...base, awarded: false, xp: 0, reason: "The solution was shown, so this exercise earns no XP." }
  return { ...base, awarded: true, xp: amount }
}
