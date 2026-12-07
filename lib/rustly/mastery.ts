import { and, eq, gt, inArray, like, or } from "drizzle-orm"
import { loadBackbone, type Backbone } from "./backbone"
import type { Db } from "./db/client"
import { exercise, reviewEvent, xpEvent } from "./db/schema"
import { getCurrentPlan, type Plan } from "./plan"
import { xpFor, type XpDetail } from "./xp"

export type Evidence = { conceptId: string; weight: number; at: Date; kind: "exercise" | "boss" | "check" | "review" }

export type MasteryState = "mastered" | "fading" | "started" | "new"

export type ConceptMastery = {
  conceptId: string
  /** Integer percent, 0-100. */
  mastery: number
  state: MasteryState
  /** The last positive evidence: the decay clock runs from here. */
  lastAt: Date | null
  halfLifeDays: number
  /** The last evidence of any sign (a wrong review included). Absent for a concept with none. */
  lastEvidenceAt?: Date | null
}

// Decided (Phase 3 plan): evidence weights.
export const WEIGHTS = {
  "first-try": 1.0,
  passed: 0.8,
  "final-hint": 0.5,
  "solution-shown": 0.2,
  check: 0.4,
  boss: 1.0,
  reviewCorrect: 0.6,
  reviewWrong: -0.3,
} as const

export const BASE_HALF_LIFE_DAYS = 7
export const MASTERED = 80
const DAY_MS = 86_400_000

const WEIGHT_BY_DETAIL: Record<XpDetail, number> = {
  "first-try": WEIGHTS["first-try"],
  passed: WEIGHTS.passed,
  "final-hint": WEIGHTS["final-hint"],
  "solution-shown": WEIGHTS["solution-shown"],
  "passed-after-solution": WEIGHTS["solution-shown"],
}

/** For xp_event rows written before the detail column: xpFor's amounts are distinct per outcome. */
function detailFromAmount(kind: "exercise" | "boss", amount: number): XpDetail {
  if (amount <= 0) return "solution-shown"
  const p = { kind, passed: true, solutionShown: false }
  if (amount === xpFor({ ...p, firstTry: true, finalHintUsed: false })) return "first-try"
  if (amount === xpFor({ ...p, firstTry: false, finalHintUsed: false })) return "passed"
  if (amount === xpFor({ ...p, firstTry: true, finalHintUsed: true })) return "final-hint"
  if (amount === xpFor({ ...p, firstTry: false, finalHintUsed: true })) return "final-hint"
  return "passed"
}

/**
 * A boss weighs 1.0 when passed cleanly (first try or not); a final hint or a
 * shown solution lowers it like an exercise, so a shown boss solution is 0.2.
 */
function bossWeight(detail: XpDetail): number {
  return detail === "first-try" || detail === "passed" ? WEIGHTS.boss : WEIGHT_BY_DETAIL[detail]
}

/**
 * Evidence from the learner's xp_event and counted review_event rows. Lesson
 * concepts come from the current plan: a lesson no longer in it credits
 * nothing. A boss credits every concept of its backbone module.
 */
export async function evidenceFor(
  db: Db,
  userId: string,
  backbone: Backbone = loadBackbone(),
  /** The current plan when the caller already has it (undefined: read it). */
  plan?: Plan | null,
): Promise<Evidence[]> {
  const [xpRows, reviews, currentPlan] = await Promise.all([
    db
      .select({ amount: xpEvent.amount, ref: xpEvent.ref, detail: xpEvent.detail, at: xpEvent.createdAt })
      .from(xpEvent)
      .where(eq(xpEvent.userId, userId)),
    db
      .select({ conceptId: reviewEvent.conceptId, correct: reviewEvent.correct, at: reviewEvent.createdAt })
      .from(reviewEvent)
      .where(and(eq(reviewEvent.userId, userId), eq(reviewEvent.counted, true))),
    plan === undefined ? getCurrentPlan(db, userId).then((c) => c?.plan ?? null) : Promise.resolve(plan),
  ])

  const lessonConcepts = new Map<string, string[]>()
  for (const m of currentPlan?.modules ?? []) for (const l of m.lessons) lessonConcepts.set(l.id, l.concepts)
  const moduleConcepts = new Map(backbone.modules.map((m) => [m.id, m.concepts.map((c) => c.id)]))

  // exercise:<id> refs, and boss:<id> refs that aren't a module (a boss made outside a module thread).
  const exerciseIds = xpRows.flatMap((r) => {
    const [kind, id] = splitRef(r.ref)
    return kind === "exercise" || (kind === "boss" && !moduleConcepts.has(id)) ? [id] : []
  })
  const exerciseLesson = new Map<string, string | null>()
  if (exerciseIds.length) {
    const rows = await db
      .select({ id: exercise.id, lessonId: exercise.lessonId })
      .from(exercise)
      .where(and(eq(exercise.userId, userId), inArray(exercise.id, [...new Set(exerciseIds)])))
    for (const r of rows) exerciseLesson.set(r.id, r.lessonId)
  }
  const conceptsOfExercise = (id: string) => {
    const lessonId = exerciseLesson.get(id)
    return lessonId ? (lessonConcepts.get(lessonId) ?? []) : []
  }

  const out: Evidence[] = []
  const credit = (concepts: string[], weight: number, at: Date, kind: Evidence["kind"]) => {
    for (const conceptId of new Set(concepts)) out.push({ conceptId, weight, at, kind })
  }
  for (const r of xpRows) {
    const [kind, rest] = splitRef(r.ref)
    if (kind === "exercise") {
      credit(conceptsOfExercise(rest), WEIGHT_BY_DETAIL[r.detail ?? detailFromAmount("exercise", r.amount)], r.at, "exercise")
    } else if (kind === "boss") {
      const concepts = moduleConcepts.get(rest) ?? conceptsOfExercise(rest)
      credit(concepts, bossWeight(r.detail ?? detailFromAmount("boss", r.amount)), r.at, "boss")
    } else if (kind === "check") {
      // check:<lessonId>:<n>
      const lessonId = rest.slice(0, rest.lastIndexOf(":"))
      credit(lessonConcepts.get(lessonId) ?? [], WEIGHTS.check, r.at, "check")
    }
  }
  for (const r of reviews) {
    out.push({ conceptId: r.conceptId, weight: r.correct ? WEIGHTS.reviewCorrect : WEIGHTS.reviewWrong, at: r.at, kind: "review" })
  }
  return out
}

function splitRef(ref: string): [string, string] {
  const i = ref.indexOf(":")
  return i < 0 ? [ref, ""] : [ref.slice(0, i), ref.slice(i + 1)]
}

/**
 * One replay step. A positive weight closes part of the gap to 1 (diminishing
 * returns: s + w(1 - s)); a negative weight subtracts, floored at 0. Replayed
 * in time order, so a wrong review only costs what it costs at that moment
 * and later correct reviews can win the strength back.
 */
function applyWeight(s: number, w: number): number {
  return w > 0 ? s + Math.min(w, 1) * (1 - s) : Math.max(0, s + w)
}

function stateFor(mastery: number, peakStrength: number): MasteryState {
  if (mastery >= MASTERED) return "mastered"
  if (peakStrength >= MASTERED / 100) return "fading"
  return mastery > 0 ? "started" : "new"
}

/**
 * Pure. Per concept, replaying its evidence in time order:
 * - strength starts at 0 and each event applies applyWeight; peak strength is its highest value along the way;
 * - half-life = 7 days x 2^(counted doublings): a correct review doubles it only when it comes at least
 *   1 day after the previous evidence AND the concept was due, i.e. its mastery just before the review
 *   was below 80;
 * - mastery = strength x 0.5^(days since the last positive evidence / half-life), as an integer percent.
 * Concepts with no evidence are absent: use masteryOf for a default.
 */
export function masteryFrom(evidence: Evidence[], now: Date): Map<string, ConceptMastery> {
  const byConcept = new Map<string, Evidence[]>()
  for (const e of evidence) {
    const list = byConcept.get(e.conceptId)
    if (list) list.push(e)
    else byConcept.set(e.conceptId, [e])
  }
  const decayed = (strength: number, lastAt: Date | null, at: Date, halfLifeDays: number) =>
    lastAt ? Math.round(strength * 0.5 ** (Math.max(0, at.getTime() - lastAt.getTime()) / DAY_MS / halfLifeDays) * 100) : 0
  const out = new Map<string, ConceptMastery>()
  for (const [conceptId, list] of byConcept) {
    list.sort((a, b) => a.at.getTime() - b.at.getTime())
    let strength = 0
    let peak = 0
    let doublings = 0
    let prevAt: Date | null = null
    let lastAt: Date | null = null
    for (const e of list) {
      if (e.kind === "review" && e.weight > 0 && prevAt && e.at.getTime() - prevAt.getTime() >= DAY_MS) {
        const before = decayed(strength, lastAt, e.at, BASE_HALF_LIFE_DAYS * 2 ** doublings)
        if (before < MASTERED) doublings++
      }
      strength = applyWeight(strength, e.weight)
      peak = Math.max(peak, strength)
      if (e.weight > 0) lastAt = e.at
      prevAt = e.at
    }
    const halfLifeDays = BASE_HALF_LIFE_DAYS * 2 ** doublings
    const mastery = decayed(strength, lastAt, now, halfLifeDays)
    out.set(conceptId, { conceptId, mastery, state: stateFor(mastery, peak), lastAt, halfLifeDays, lastEvidenceAt: prevAt })
  }
  return out
}

/** A concept's mastery, or 0 and "new" when it has no evidence. */
export function masteryOf(map: Map<string, ConceptMastery>, conceptId: string): ConceptMastery {
  return (
    map.get(conceptId) ?? { conceptId, mastery: 0, state: "new", lastAt: null, halfLifeDays: BASE_HALF_LIFE_DAYS }
  )
}

export async function conceptMastery(
  db: Db,
  userId: string,
  now: Date = new Date(),
  backbone: Backbone = loadBackbone(),
  plan?: Plan | null,
): Promise<Map<string, ConceptMastery>> {
  return masteryFrom(await evidenceFor(db, userId, backbone, plan), now)
}

/** Per backbone module: the mean mastery over its required concepts; 0 when it has none. */
export function moduleMastery(map: Map<string, ConceptMastery>, backbone: Backbone): Map<string, number> {
  return new Map(
    backbone.modules.map((m) => [
      m.id,
      m.concepts.length ? m.concepts.reduce((sum, c) => sum + masteryOf(map, c.id).mastery, 0) / m.concepts.length : 0,
    ]),
  )
}

/**
 * The module ids whose boss the learner has beaten: an xp_event with ref
 * boss:<module id> exists with amount > 0 or detail "passed-after-solution"
 * (a shown boss solution earns 0 and counts only once the boss is passed).
 */
export async function beatenBosses(db: Db, userId: string): Promise<Set<string>> {
  const rows = await db
    .select({ ref: xpEvent.ref })
    .from(xpEvent)
    .where(
      and(
        eq(xpEvent.userId, userId),
        like(xpEvent.ref, "boss:%"),
        or(gt(xpEvent.amount, 0), eq(xpEvent.detail, "passed-after-solution")),
      ),
    )
  return new Set(rows.map((r) => r.ref.slice("boss:".length)))
}

/**
 * The backbone module ids the learner has unlocked, in backbone order. Module 1
 * is always unlocked; module N is unlocked once the module N-1 boss is beaten
 * (see beatenBosses).
 */
export async function unlockedModules(db: Db, userId: string, backbone: Backbone = loadBackbone()): Promise<string[]> {
  return unlockedFrom(await beatenBosses(db, userId), backbone)
}

/** Pure: the unlocked module ids, in backbone order, from the set of beaten boss ids. */
export function unlockedFrom(beaten: Set<string>, backbone: Backbone): string[] {
  return backbone.modules.filter((m, i) => i === 0 || beaten.has(backbone.modules[i - 1].id)).map((m) => m.id)
}
