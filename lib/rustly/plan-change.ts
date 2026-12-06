import { randomUUID } from "node:crypto"
import { and, desc, eq, gte, sql } from "drizzle-orm"
import type { Backbone } from "./backbone"
import type { CargoResult } from "./cargo-output"
import type { Db } from "./db/client"
import { attempt, lessonProgress, planProposal } from "./db/schema"
import { conceptMastery, type ConceptMastery } from "./mastery"
import { getCurrentPlan, validatePlan, type Plan } from "./plan"
import { changeKey, diffPlans, type PlanDiffItem } from "./plan-diff"

export { changeKey, diffPlans, type PlanDiffItem }

export const PLAN_CHANGE_KIND = "plan-change"
export const PLAN_CHANGE_TRIGGERS = ["repeated-error", "clean-passes", "failed-boss", "fading", "learner-asked"] as const
export type PlanChangeTrigger = (typeof PLAN_CHANGE_TRIGGERS)[number]

const DECLINE_DAYS = 7
const DAY_MS = 24 * 60 * 60 * 1000
/** planSignals reads only this many of the newest attempts. */
const SIGNAL_WINDOW = 500
const REPEATED_ERROR = 3
const CLEAN_PASSES = 2
/** A fading concept below this mastery percent raises a signal. */
const FADED_BELOW = 50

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

/** When the user's latest plan-change proposal with this trigger was recorded (accepted or declined). */
async function lastProposalAt(db: Db, userId: string, trigger: PlanChangeTrigger): Promise<Date | null> {
  const [row] = await db
    .select({ at: planProposal.createdAt })
    .from(planProposal)
    .where(
      and(
        eq(planProposal.userId, userId),
        eq(planProposal.kind, PLAN_CHANGE_KIND),
        eq(planProposal.trigger, trigger),
      ),
    )
    .orderBy(desc(planProposal.createdAt))
    .limit(1)
  return row?.at ?? null
}

/**
 * Evidence a plan change may be due, from the learner's attempts. [] when
 * nothing qualifies.
 * - Repeated error: an error code in 3+ attempts on one lesson. Cleared when
 *   the lesson is completed, when its latest attempt passed, or by a
 *   repeated-error proposal (only attempts after it count).
 * - Clean first-try passes: the latest-attempted lessons (by attempt time),
 *   2+ in a row, each passed on its first attempt. Only lessons attempted
 *   after the last clean-passes proposal count.
 * - Fading: a concept in state "fading" below 50% that a lesson of the
 *   current plan lists in its concepts and that isn't done yet. The signal
 *   asks for a review first. Cleared for a concept by a fading proposal
 *   recorded after that concept's last evidence.
 * `known` passes the current plan and mastery map when the caller already
 * has them (the tutor route reads them once per turn).
 */
export async function planSignals(
  db: Db,
  userId: string,
  now: Date = new Date(),
  known: { plan?: Plan | null; mastery?: Map<string, ConceptMastery> } = {},
): Promise<string[]> {
  const plan =
    known.plan !== undefined ? known.plan : ((await getCurrentPlan(db, userId))?.plan ?? null)
  const [newestFirst, completed, errorReset, cleanReset, fadingReset, mastery] = await Promise.all([
    db
      .select({ lessonId: attempt.lessonId, status: attempt.status, summary: attempt.summary, at: attempt.createdAt })
      .from(attempt)
      .where(eq(attempt.userId, userId))
      .orderBy(desc(attempt.createdAt), desc(attempt.id))
      .limit(SIGNAL_WINDOW),
    completedLessonIds(db, userId),
    lastProposalAt(db, userId, "repeated-error"),
    lastProposalAt(db, userId, "clean-passes"),
    lastProposalAt(db, userId, "fading"),
    known.mastery ?? conceptMastery(db, userId, now, undefined, plan),
  ])
  const done = new Set(completed)

  type LessonStats = { first: string; latest: string; latestAt: Date; codes: Map<string, number> }
  const lessons = new Map<string, LessonStats>()
  for (const r of [...newestFirst].reverse()) {
    if (!r.lessonId) continue
    const stats = lessons.get(r.lessonId) ?? { first: r.status, latest: r.status, latestAt: r.at, codes: new Map() }
    stats.latest = r.status
    stats.latestAt = r.at
    if (!errorReset || r.at > errorReset) {
      const codes = new Set(
        ((r.summary as CargoResult | null)?.diagnostics ?? [])
          .filter((d) => d.level === "error" && d.code)
          .map((d) => d.code as string),
      )
      for (const c of codes) stats.codes.set(c, (stats.codes.get(c) ?? 0) + 1)
    }
    lessons.set(r.lessonId, stats)
  }

  const signals: string[] = []
  for (const [lessonId, stats] of lessons) {
    if (done.has(lessonId) || stats.latest === "pass") continue
    for (const [code, n] of stats.codes) {
      if (n >= REPEATED_ERROR) signals.push(`${code} seen ${n} times on lesson "${lessonId}"`)
    }
  }

  const clean: string[] = []
  const byRecent = [...lessons].sort(([, a], [, b]) => b.latestAt.getTime() - a.latestAt.getTime())
  for (const [lessonId, stats] of byRecent) {
    if (stats.first !== "pass" || (cleanReset && stats.latestAt <= cleanReset)) break
    clean.unshift(lessonId)
  }
  if (clean.length >= CLEAN_PASSES) {
    signals.push(
      `${clean.length} clean first-try passes in a row (lessons ${clean.map((l) => `"${l}"`).join(", ")})`,
    )
  }

  const faded = new Set<string>()
  for (const m of plan?.modules ?? []) {
    for (const l of m.lessons) {
      if (done.has(l.id)) continue
      for (const id of l.concepts) {
        const c = mastery.get(id)
        if (!c || c.state !== "fading" || c.mastery >= FADED_BELOW || faded.has(id)) continue
        faded.add(id)
        const lastEvidence = c.lastEvidenceAt ?? c.lastAt
        if (fadingReset && (!lastEvidence || fadingReset > lastEvidence)) continue
        signals.push(
          `concept "${id}" has faded to ${c.mastery}% — suggest a review first; propose a plan change only if reviews don't bring it back`,
        )
      }
    }
  }
  return signals
}
