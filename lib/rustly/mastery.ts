import { and, eq, gt, inArray, like } from "drizzle-orm"
import { loadBackbone, type Backbone } from "./backbone"
import type { Db } from "./db/client"
import { exercise, reviewEvent, xpEvent } from "./db/schema"
import { getCurrentPlan } from "./plan"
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
export async function evidenceFor(db: Db, userId: string, backbone: Backbone = loadBackbone()): Promise<Evidence[]> {
  const [xpRows, reviews, current] = await Promise.all([
    db
      .select({ amount: xpEvent.amount, ref: xpEvent.ref, detail: xpEvent.detail, at: xpEvent.createdAt })
      .from(xpEvent)
      .where(eq(xpEvent.userId, userId)),
    db
      .select({ conceptId: reviewEvent.conceptId, correct: reviewEvent.correct, at: reviewEvent.createdAt })
      .from(reviewEvent)
      .where(and(eq(reviewEvent.userId, userId), eq(reviewEvent.counted, true))),
    getCurrentPlan(db, userId),
  ])

  const lessonConcepts = new Map<string, string[]>()
  for (const m of current?.plan.modules ?? []) for (const l of m.lessons) lessonConcepts.set(l.id, l.concepts)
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

/** Strength: 1 - prod(1 - w) over the positive weights, minus the negatives, clamped to [0, 1]. */
function strengthOf(weights: number[]): number {
  let miss = 1
  let minus = 0
  for (const w of weights) {
    if (w > 0) miss *= 1 - Math.min(w, 1)
    else minus -= w
  }
  return Math.min(1, Math.max(0, 1 - miss - minus))
}

function stateFor(mastery: number, peakStrength: number): MasteryState {
  if (mastery >= MASTERED) return "mastered"
  if (peakStrength >= MASTERED / 100) return "fading"
  return mastery > 0 ? "started" : "new"
}

/**
 * Pure. Per concept, replaying its evidence in time order:
 * - strength as in strengthOf; peak strength is its highest value along the way;
 * - half-life = 7 days x 2^(correct reviews made at least 1 day after the previous evidence);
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
  const out = new Map<string, ConceptMastery>()
  for (const [conceptId, list] of byConcept) {
    list.sort((a, b) => a.at.getTime() - b.at.getTime())
    const weights: number[] = []
    let peak = 0
    let doublings = 0
    let prevAt: Date | null = null
    let lastAt: Date | null = null
    for (const e of list) {
      if (e.kind === "review" && e.weight > 0 && prevAt && e.at.getTime() - prevAt.getTime() >= DAY_MS) doublings++
      weights.push(e.weight)
      peak = Math.max(peak, strengthOf(weights))
      if (e.weight > 0) lastAt = e.at
      prevAt = e.at
    }
    const strength = strengthOf(weights)
    const halfLifeDays = BASE_HALF_LIFE_DAYS * 2 ** doublings
    const days = lastAt ? Math.max(0, now.getTime() - lastAt.getTime()) / DAY_MS : 0
    const mastery = lastAt ? Math.round(strength * 0.5 ** (days / halfLifeDays) * 100) : 0
    out.set(conceptId, { conceptId, mastery, state: stateFor(mastery, peak), lastAt, halfLifeDays })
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
): Promise<Map<string, ConceptMastery>> {
  return masteryFrom(await evidenceFor(db, userId, backbone), now)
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
 * The backbone module ids the learner has unlocked, in backbone order. Module 1
 * is always unlocked; module N is unlocked once an xp_event with ref
 * boss:<module N-1 id> and amount > 0 exists (a shown boss solution earns 0
 * and doesn't unlock).
 */
export async function unlockedModules(db: Db, userId: string, backbone: Backbone = loadBackbone()): Promise<string[]> {
  const rows = await db
    .select({ ref: xpEvent.ref })
    .from(xpEvent)
    .where(and(eq(xpEvent.userId, userId), like(xpEvent.ref, "boss:%"), gt(xpEvent.amount, 0)))
  const beaten = new Set(rows.map((r) => r.ref.slice("boss:".length)))
  return backbone.modules.filter((m, i) => i === 0 || beaten.has(backbone.modules[i - 1].id)).map((m) => m.id)
}
