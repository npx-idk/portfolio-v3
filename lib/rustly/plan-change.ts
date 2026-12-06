import { randomUUID } from "node:crypto"
import { and, desc, eq, gte, sql } from "drizzle-orm"
import type { Backbone } from "./backbone"
import type { CargoResult } from "./cargo-output"
import type { Db } from "./db/client"
import { attempt, lessonProgress, planProposal } from "./db/schema"
import { validatePlan, type Plan } from "./plan"
import { changeKey, diffPlans, type PlanDiffItem } from "./plan-diff"

export { changeKey, diffPlans, type PlanDiffItem }

export const PLAN_CHANGE_KIND = "plan-change"
export const PLAN_CHANGE_TRIGGERS = ["repeated-error", "clean-passes", "failed-boss", "fading", "learner-asked"] as const
export type PlanChangeTrigger = (typeof PLAN_CHANGE_TRIGGERS)[number]

const DECLINE_DAYS = 7
const DAY_MS = 24 * 60 * 60 * 1000
/** planSignals reads only this many of the newest attempts. */
const SIGNAL_WINDOW = 50
const REPEATED_ERROR = 3
const CLEAN_PASSES = 2

export type PlanChangePayload = { key: string; diff: PlanDiffItem[] }

const lessonIds = (plan: Plan) => new Set(plan.modules.flatMap((m) => m.lessons.map((l) => l.id)))

/**
 * Violations of the plan-change rules; [] when `after` is an allowed change
 * of `before`: a valid later plan, every completed lesson kept, no detailed
 * module turned back into an outline (each detailed module covers every
 * required concept: validatePlan), the learner block unchanged, and at least
 * one actual change.
 */
export function validatePlanChange(
  before: Plan,
  after: Plan,
  ctx: { backbone: Backbone; completedLessonIds: string[] },
): string[] {
  const problems = validatePlan(after, ctx.backbone, { first: false })
  if (problems.length > 0 && !Array.isArray(after?.modules)) return problems

  const learner = (p: Plan) => JSON.stringify([p.learner?.background, p.learner?.goals, p.learner?.hoursPerWeek])
  if (learner(before) !== learner(after)) {
    problems.push("the learner block (background, goals, hours per week) can't change in a plan change")
  }

  const kept = lessonIds(after)
  const was = lessonIds(before)
  for (const id of ctx.completedLessonIds) {
    if (was.has(id) && !kept.has(id)) problems.push(`lesson "${id}" is already done and can't be removed`)
  }

  const afterById = new Map(after.modules.map((m) => [m.moduleId, m]))
  for (const bm of before.modules) {
    if (bm.detail === "lessons" && afterById.get(bm.moduleId)?.detail === "outline") {
      problems.push(`module "${bm.moduleId}" is planned in lessons and can't go back to an outline`)
    }
  }

  if (problems.length === 0 && diffPlans(before, after).length === 0) {
    problems.push("the proposal makes no change to the plan")
  }
  return problems
}

export async function completedLessonIds(db: Db, userId: string): Promise<string[]> {
  const rows = await db
    .select({ lessonId: lessonProgress.lessonId })
    .from(lessonProgress)
    .where(and(eq(lessonProgress.userId, userId), eq(lessonProgress.status, "done")))
  return rows.map((r) => r.lessonId)
}

/** The learner declined the change with this key in the last 7 days. */
export async function recentlyDeclined(db: Db, userId: string, key: string, now = new Date()): Promise<boolean> {
  const since = new Date(now.getTime() - DECLINE_DAYS * DAY_MS)
  const rows = await db
    .select({ id: planProposal.id })
    .from(planProposal)
    .where(
      and(
        eq(planProposal.userId, userId),
        eq(planProposal.kind, PLAN_CHANGE_KIND),
        eq(planProposal.status, "declined"),
        gte(planProposal.createdAt, since),
        sql`${planProposal.payload}->>'key' = ${key}`,
      ),
    )
    .limit(1)
  return rows.length > 0
}

type ProposalRecord = PlanChangePayload & { reason: string; trigger: string; toolCallId?: string }

/** Records a declined proposal. With a toolCallId it's idempotent: one row per call. */
export async function recordDeclined(db: Db, userId: string, input: ProposalRecord): Promise<void> {
  await db
    .insert(planProposal)
    .values({
      id: input.toolCallId ? `declined:${userId}:${input.toolCallId}` : randomUUID(),
      userId,
      kind: PLAN_CHANGE_KIND,
      payload: { key: input.key, diff: input.diff } satisfies PlanChangePayload,
      reason: input.reason,
      trigger: input.trigger,
      status: "declined",
    })
    .onConflictDoNothing()
}

export async function recordAccepted(db: Db, userId: string, input: ProposalRecord): Promise<void> {
  await db.insert(planProposal).values({
    id: randomUUID(),
    userId,
    kind: PLAN_CHANGE_KIND,
    payload: { key: input.key, diff: input.diff } satisfies PlanChangePayload,
    reason: input.reason,
    trigger: input.trigger,
    status: "accepted",
  })
}

/**
 * Evidence a plan change may be due, from the newest attempts: an error code
 * seen 3+ times on one lesson, and 2+ passes in a row as a lesson's latest
 * attempts. [] when nothing qualifies.
 */
export async function planSignals(db: Db, userId: string): Promise<string[]> {
  const rows = await db
    .select({ lessonId: attempt.lessonId, status: attempt.status, summary: attempt.summary })
    .from(attempt)
    .where(eq(attempt.userId, userId))
    .orderBy(desc(attempt.createdAt), desc(attempt.id))
    .limit(SIGNAL_WINDOW)

  const errors = new Map<string, Map<string, number>>() // lesson -> code -> attempts
  const streak = new Map<string, number>() // lesson -> passes in a row, newest first
  const broken = new Set<string>()
  for (const r of rows) {
    if (!r.lessonId) continue
    const codes = new Set(
      ((r.summary as CargoResult | null)?.diagnostics ?? [])
        .filter((d) => d.level === "error" && d.code)
        .map((d) => d.code as string),
    )
    const counts = errors.get(r.lessonId) ?? new Map<string, number>()
    for (const c of codes) counts.set(c, (counts.get(c) ?? 0) + 1)
    errors.set(r.lessonId, counts)

    if (broken.has(r.lessonId)) continue
    if (r.status === "pass") streak.set(r.lessonId, (streak.get(r.lessonId) ?? 0) + 1)
    else broken.add(r.lessonId)
  }

  const signals: string[] = []
  for (const [lessonId, counts] of errors) {
    for (const [code, n] of counts) {
      if (n >= REPEATED_ERROR) signals.push(`${code} seen ${n} times on lesson "${lessonId}"`)
    }
  }
  for (const [lessonId, n] of streak) {
    if (n >= CLEAN_PASSES) signals.push(`${n} clean passes in a row on lesson "${lessonId}"`)
  }
  return signals
}
