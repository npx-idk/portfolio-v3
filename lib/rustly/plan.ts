import { randomUUID } from "node:crypto"
import { desc, eq } from "drizzle-orm"
import { z } from "zod"
import { loadBackbone, type Backbone } from "./backbone"
import type { Db } from "./db/client"
import { lessonProgress, planVersion } from "./db/schema"

const LessonSchema = z.object({
  id: z.string().min(1).describe("Unique lesson id, e.g. values-types-1"),
  title: z.string().min(1),
  goal: z.string().min(1).describe("What the learner can do afterwards"),
  concepts: z.array(z.string()).describe("Backbone concept ids this lesson covers"),
  exercise: z.string().min(1).describe("The exercise the learner runs locally"),
  minutes: z.number().int().positive(),
  kind: z.enum(["core", "remedial", "stretch"]),
})

const PlanModuleSchema = z.object({
  moduleId: z.string().min(1).describe("Backbone module id"),
  detail: z.enum(["lessons", "outline"]),
  lessons: z.array(LessonSchema).describe("Empty for outline modules"),
  outline: z.string().optional().describe("Required for outline modules"),
})

export const PlanSchema = z.object({
  learner: z.object({
    background: z.string().min(1),
    goals: z.string().min(1),
    hoursPerWeek: z.number().positive(),
  }),
  modules: z.array(PlanModuleSchema).describe("Every backbone module, in backbone order"),
})

export type Lesson = z.infer<typeof LessonSchema>
export type PlanModule = z.infer<typeof PlanModuleSchema>
export type Plan = z.infer<typeof PlanSchema>

/**
 * Returns human-readable violations; [] when the plan is valid. `first`
 * (default true): the learner's first plan, where modules 1-3 must be
 * planned in detail. Later versions may keep any module as an outline.
 */
export function validatePlan(plan: Plan, backbone: Backbone, opts: { first?: boolean } = {}): string[] {
  const first = opts.first ?? true
  const parsed = PlanSchema.safeParse(plan)
  if (!parsed.success) {
    return parsed.error.issues.map((i) => `${i.path.join(".") || "plan"}: ${i.message}`)
  }
  const { modules } = parsed.data
  const problems: string[] = []
  const known = new Set(backbone.modules.map((m) => m.id))

  const seenModules = new Set<string>()
  for (const pm of modules) {
    if (!known.has(pm.moduleId)) problems.push(`unknown module "${pm.moduleId}"`)
    else if (seenModules.has(pm.moduleId)) problems.push(`module "${pm.moduleId}" appears more than once`)
    seenModules.add(pm.moduleId)
  }
  for (const bm of backbone.modules) {
    if (!seenModules.has(bm.id)) problems.push(`missing module "${bm.id}"`)
  }
  const expectedOrder = backbone.modules.map((m) => m.id).join(",")
  const actualOrder = modules.map((m) => m.moduleId).join(",")
  if (problems.length === 0 && expectedOrder !== actualOrder) {
    problems.push("modules must be in backbone order (this keeps prerequisites first)")
  }

  const lessonIds = new Set<string>()
  for (const pm of modules) {
    const bm = backbone.modules.find((m) => m.id === pm.moduleId)
    if (!bm) continue
    for (const l of pm.lessons) {
      if (lessonIds.has(l.id)) problems.push(`lesson ids must be unique: "${l.id}" is repeated`)
      lessonIds.add(l.id)
    }
    if (pm.detail === "outline") {
      if (!pm.outline?.trim()) problems.push(`module "${pm.moduleId}" is an outline and needs a non-empty outline`)
      if (first && bm.number <= 3) problems.push(`module "${pm.moduleId}" must be planned in detail ("lessons") in the first plan`)
      continue
    }
    if (pm.lessons.length === 0) problems.push(`module "${pm.moduleId}" has no lessons`)
    const valid = new Set(bm.concepts.map((c) => c.id))
    const covered = new Set<string>()
    for (const l of pm.lessons) {
      for (const c of l.concepts) {
        if (!valid.has(c)) problems.push(`unknown concept "${c}" in lesson "${l.id}" (module "${pm.moduleId}")`)
        covered.add(c)
      }
    }
    for (const c of valid) {
      if (!covered.has(c)) problems.push(`module "${pm.moduleId}" does not cover required concept "${c}"`)
    }
  }
  return problems
}

/**
 * Validates, then stores the plan as the user's next version. Returns the new
 * version. Version 1 is checked with the first-plan rules.
 */
export async function savePlanVersion(
  db: Db,
  userId: string,
  plan: Plan,
  reason: string,
  backbone: Backbone = loadBackbone(),
): Promise<number> {
  const [latest] = await db
    .select({ version: planVersion.version })
    .from(planVersion)
    .where(eq(planVersion.userId, userId))
    .orderBy(desc(planVersion.version))
    .limit(1)
  const version = (latest?.version ?? 0) + 1
  const problems = validatePlan(plan, backbone, { first: version === 1 })
  if (problems.length > 0) throw new Error(`Invalid plan:\n${problems.join("\n")}`)
  // A concurrent writer picking the same version trips the unique constraint; let it throw.
  await db.insert(planVersion).values({ id: randomUUID(), userId, version, plan, reason })
  return version
}

export async function getCurrentPlan(
  db: Db,
  userId: string,
): Promise<{ version: number; plan: Plan } | null> {
  const [row] = await db
    .select()
    .from(planVersion)
    .where(eq(planVersion.userId, userId))
    .orderBy(desc(planVersion.version))
    .limit(1)
  return row ? { version: row.version, plan: row.plan as Plan } : null
}

export type PlanVersionRow = { version: number; plan: Plan; reason: string | null; createdAt: Date }

/** Every saved version of the user's plan, newest first. */
export async function listPlanVersions(db: Db, userId: string): Promise<PlanVersionRow[]> {
  const rows = await db
    .select({
      version: planVersion.version,
      plan: planVersion.plan,
      reason: planVersion.reason,
      createdAt: planVersion.createdAt,
    })
    .from(planVersion)
    .where(eq(planVersion.userId, userId))
    .orderBy(desc(planVersion.version))
  return rows.map((r) => ({ ...r, plan: r.plan as Plan }))
}

/** First lesson, in plan order, not marked done. Null with no plan or when everything is done. */
export async function currentPosition(
  db: Db,
  userId: string,
  /** The current plan when the caller already has it (undefined: read it). */
  known?: { plan: Plan } | null,
): Promise<{ moduleId: string; lesson: Lesson } | null> {
  const current = known === undefined ? await getCurrentPlan(db, userId) : known
  if (!current) return null
  const rows = await db
    .select({ lessonId: lessonProgress.lessonId, status: lessonProgress.status })
    .from(lessonProgress)
    .where(eq(lessonProgress.userId, userId))
  const done = new Set(rows.filter((r) => r.status === "done").map((r) => r.lessonId))
  for (const m of current.plan.modules) {
    for (const lesson of m.lessons) {
      if (!done.has(lesson.id)) return { moduleId: m.moduleId, lesson }
    }
  }
  return null
}

/**
 * Marks a lesson done (idempotent). Does NOT check the lesson exists in the
 * learner's plan; the caller (the tool in Task 9) must validate that.
 */
export async function completeLesson(db: Db, userId: string, lessonId: string): Promise<void> {
  const completedAt = new Date()
  await db
    .insert(lessonProgress)
    .values({ id: randomUUID(), userId, lessonId, status: "done", completedAt })
    .onConflictDoUpdate({
      target: [lessonProgress.userId, lessonProgress.lessonId],
      set: { status: "done", completedAt },
    })
}
