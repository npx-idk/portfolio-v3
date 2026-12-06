import { tool, type ToolApprovalStatus } from "ai"
import { z } from "zod"
import { loadBackbone, type Backbone } from "../backbone"
import { saveCodeReview } from "../code-review"
import { lookupErrorCode, searchCorpus } from "../corpus"
import type { Db } from "../db/client"
import { revealHint } from "../hints"
import { EXERCISE_FILES, ExerciseInputSchema, getExercise, saveExercise } from "../exercises"
import {
  completeLesson,
  currentPosition,
  getCurrentPlan,
  PlanSchema,
  savePlanVersion,
  validatePlan,
  type Plan,
} from "../plan"
import {
  changeKey,
  completedLessonIds,
  diffPlans,
  PLAN_CHANGE_TRIGGERS,
  recentlyDeclined,
  recordAccepted,
  validatePlanChange,
  type PlanDiffItem,
} from "../plan-change"
import { verifySolution } from "../playground"
import { NOTHING_DUE, recordReview, reviewSet } from "../review"
import { addNote, getProgress, listNotes } from "../store"
import { recordResult, RecordResultInputSchema } from "../xp"

export type TutorContext = { db: Db; userId: string; moduleId: string }

const MAX_LESSON_HITS = 5
const MAX_EXERCISE_CALLS = 2
export const TOO_MANY_EXERCISE_CALLS =
  "Too many attempts this turn; explain the exercise idea and try again next turn."

const draftPlanInput = z.object({
  plan: PlanSchema,
  reason: z.string().min(1).describe("One line on why this plan fits the learner"),
})

export const BOSS_LOCKED = "Boss unlocks when the module's lessons are done."

/**
 * The lessonId to save with a new exercise: one from the current plan, or,
 * when omitted, the current lesson (null without a plan). A boss needs every
 * lesson of the thread's module in the plan done. Returns a problem otherwise.
 */
async function checkExercise(
  ctx: TutorContext,
  input: { lessonId?: string; kind: string },
): Promise<{ ok: true; lessonId: string | undefined } | { ok: false; problem: string }> {
  const current = await getCurrentPlan(ctx.db, ctx.userId)
  const lessons = current?.plan.modules.flatMap((m) => m.lessons) ?? []
  if (input.lessonId !== undefined && !lessons.some((l) => l.id === input.lessonId)) {
    return { ok: false, problem: `Unknown lessonId "${input.lessonId}": use a lesson id from the learner's current plan.` }
  }
  if (input.kind === "boss") {
    const own = current?.plan.modules.find((m) => m.moduleId === ctx.moduleId)?.lessons ?? []
    const done = new Set(await completedLessonIds(ctx.db, ctx.userId))
    if (own.length === 0 || !own.every((l) => done.has(l.id))) return { ok: false, problem: BOSS_LOCKED }
  }
  const lessonId = input.lessonId ?? (current ? (await currentPosition(ctx.db, ctx.userId))?.lesson.id : undefined)
  return { ok: true, lessonId }
}

export const ALREADY_PLANNED = "The learner already has a plan: use proposePlanChange to change it."

/**
 * Approval rule for draftPlan (AI SDK 7 `toolApproval`, which replaces the
 * deprecated tool-level `needsApproval`). A plan that breaks a backbone rule,
 * or any plan once the learner has one (changes go through
 * proposePlanChange), skips the approval card and runs, so execute can hand
 * the violations back to the model; a valid first plan waits for the learner.
 */
export function draftPlanApproval(ctx: TutorContext, backbone: Backbone = loadBackbone()) {
  return async ({ plan }: { plan: Plan; reason?: string }): Promise<ToolApprovalStatus> => {
    if (await getCurrentPlan(ctx.db, ctx.userId)) return undefined
    return validatePlan(plan, backbone).length === 0 ? "user-approval" : undefined
  }
}

const proposePlanChangeInput = z.object({
  plan: PlanSchema.describe("The whole updated plan: the current plan with the change applied"),
  reason: z.string().min(1).describe("One line on why, citing the signal or the learner's request"),
  trigger: z.enum(PLAN_CHANGE_TRIGGERS).describe("What prompted the change"),
})

type PlanChangeCheck =
  | { ok: false; violations: string[] }
  | { ok: false; declinedRecently: true }
  | { ok: true; diff: PlanDiffItem[]; key: string }

/** The plan-change rules plus "not declined in the last 7 days", against the current plan. */
async function checkPlanChange(ctx: TutorContext, backbone: Backbone, plan: Plan): Promise<PlanChangeCheck> {
  const current = await getCurrentPlan(ctx.db, ctx.userId)
  if (!current) return { ok: false, violations: ["The learner has no plan yet: use draftPlan."] }
  const violations = validatePlanChange(current.plan, plan, {
    backbone,
    completedLessonIds: await completedLessonIds(ctx.db, ctx.userId),
  })
  if (violations.length > 0) return { ok: false, violations }
  const diff = diffPlans(current.plan, plan)
  const key = changeKey(diff)
  if (await recentlyDeclined(ctx.db, ctx.userId, key)) return { ok: false, declinedRecently: true }
  return { ok: true, diff, key }
}

/**
 * Approval rule for proposePlanChange: a change that breaks a rule, or that
 * the learner declined in the last 7 days, skips the card and runs, so
 * execute can tell the model why; a valid change waits for the learner.
 */
export function planChangeApproval(ctx: TutorContext, backbone: Backbone = loadBackbone()) {
  return async ({ plan }: { plan: Plan; reason?: string; trigger?: string }): Promise<ToolApprovalStatus> =>
    (await checkPlanChange(ctx, backbone, plan)).ok ? "user-approval" : undefined
}

/**
 * Approval rule for revealHint: asking for level 3 (the last hint, which
 * halves the exercise's XP) on the learner's own exercise waits for them.
 * Everything else runs, so execute returns the hint, the error or done. Level
 * 3 is only ever returned by execute for a level-3 call, so a parallel call
 * can't slip past the card.
 */
export function revealHintApproval(ctx: TutorContext) {
  return async ({ exerciseId, level }: { exerciseId: string; level: number }): Promise<ToolApprovalStatus> =>
    level === 3 && (await getExercise(ctx.db, ctx.userId, exerciseId)) ? "user-approval" : undefined
}

function queryTerms(query: string): string[] {
  return (query.toLowerCase().match(/[a-z0-9_]+/g) ?? []).filter((w) => w.length > 2)
}

export type TutorToolOptions = {
  /** The Playground's fetch (tests stub it). Defaults to the global fetch at call time. */
  fetchImpl?: typeof fetch
  /** The clock for the streak's "today" (tests pin it). */
  now?: () => Date
}

export function tutorTools(ctx: TutorContext, backbone: Backbone = loadBackbone(), opts: TutorToolOptions = {}) {
  const { db, userId } = ctx
  // One tutorTools per run: createExercise gets 2 tries (each up to a 20 s Playground run).
  let exerciseCalls = 0
  return {
    getProgress: tool({
      description:
        "The learner's current plan position, lessons done out of total, and their last 5 attempts.",
      inputSchema: z.object({}),
      execute: async () => getProgress(db, userId),
    }),

    getLearnerNotes: tool({
      description: "The learner's saved notes (recurring misconceptions and preferences).",
      inputSchema: z.object({}),
      execute: async () => ({ notes: (await listNotes(db, userId)).map((n) => n.text) }),
    }),

    saveLearnerNote: tool({
      description:
        'Save a short note about a recurring misconception or preference, e.g. "confuses &str and String". Max 280 characters. The learner can see and delete notes.',
      inputSchema: z.object({ text: z.string().describe("The note, at most 280 characters") }),
      execute: async ({ text }) => {
        try {
          await addNote(db, userId, text)
          return { ok: true as const }
        } catch (e) {
          return { ok: false as const, error: e instanceof Error ? e.message : String(e) }
        }
      },
    }),

    searchCurriculum: tool({
      description:
        "Keyword search over the bundled Rust Book chunks, the backbone concepts and the learner's plan lessons.",
      inputSchema: z.object({ query: z.string().min(1) }),
      execute: async ({ query }) => {
        const corpus = searchCorpus(query)
        const current = await getCurrentPlan(db, userId)
        const terms = queryTerms(query)
        const lessons =
          current && terms.length
            ? current.plan.modules
                .flatMap((m) => m.lessons.map((l) => ({ moduleId: m.moduleId, lesson: l })))
                .filter(({ moduleId, lesson }) => {
                  const hay = [moduleId, lesson.id, lesson.title, lesson.goal, ...lesson.concepts]
                    .join(" ")
                    .toLowerCase()
                  return terms.some((t) => hay.includes(t))
                })
                .slice(0, MAX_LESSON_HITS)
                .map(({ moduleId, lesson }) => ({
                  moduleId,
                  id: lesson.id,
                  title: lesson.title,
                  goal: lesson.goal,
                }))
            : []
        return { corpus, lessons }
      },
    }),

    explainErrorCode: tool({
      description:
        "The rustc error index entry (the text of `rustc --explain`) for an error code such as E0382.",
      inputSchema: z.object({ code: z.string().describe("Error code, e.g. E0382") }),
      execute: async ({ code }) => {
        const hit = lookupErrorCode(code)
        return hit ? { found: true as const, ...hit } : { found: false as const }
      },
    }),

    draftPlan: tool({
      description:
        "Propose the learner's plan after onboarding. Every backbone module in order; modules 1-3 with lessons covering every required concept, the rest as outlines. Returns violations if a rule is broken; otherwise the learner approves it.",
      inputSchema: draftPlanInput,
      execute: async ({ plan, reason }) => {
        if (await getCurrentPlan(db, userId)) return { saved: false as const, violations: [ALREADY_PLANNED] }
        const violations = validatePlan(plan, backbone)
        if (violations.length > 0) return { saved: false as const, violations }
        const version = await savePlanVersion(db, userId, plan, reason, backbone)
        return { saved: true as const, version }
      },
    }),

    proposePlanChange: tool({
      description:
        "Propose a change to the learner's current plan: add a remedial or stretch lesson inside a module, reorder lessons within a module, shorten or skip a lesson with evidence, or expand an outline module into lessons. Never drop a required concept, a completed lesson or reorder modules. Send the whole updated plan. Returns violations or declinedRecently if it can't be shown; otherwise the learner accepts or keeps their plan.",
      inputSchema: proposePlanChangeInput,
      execute: async ({ plan, reason, trigger }) => {
        const check = await checkPlanChange(ctx, backbone, plan)
        if (!check.ok) {
          return "violations" in check
            ? { saved: false as const, violations: check.violations }
            : { saved: false as const, declinedRecently: true as const }
        }
        const version = await savePlanVersion(db, userId, plan, reason, backbone)
        await recordAccepted(db, userId, { key: check.key, diff: check.diff, reason, trigger })
        return { saved: true as const, version, diff: check.diff }
      },
    }),

    createExercise: tool({
      description:
        "Create one exercise for the current lesson as a small cargo project (std only) the learner downloads and runs with `cargo test`. The solution is checked on the Rust Playground first and never shown to the learner. Returns problem (the Playground output) if the solution doesn't pass: fix the exercise and call it again. Otherwise the learner sees the exercise card.",
      inputSchema: ExerciseInputSchema,
      execute: async (raw) => {
        const checked = await checkExercise(ctx, raw)
        if (!checked.ok) return { saved: false as const, problem: checked.problem }
        const input = { ...raw, lessonId: checked.lessonId }
        exerciseCalls += 1
        if (exerciseCalls > MAX_EXERCISE_CALLS) return { saved: false as const, problem: TOO_MANY_EXERCISE_CALLS }
        const check = await verifySolution(input.solution, input.tests, opts.fetchImpl)
        if (check.status === "failed") return { saved: false as const, problem: check.output ?? "The tests did not pass." }
        const verification = check.status === "verified" ? ("verified" as const) : ("unverified" as const)
        const { id, number, dir } = await saveExercise(db, userId, input, verification, { moduleId: ctx.moduleId })
        return {
          saved: true as const,
          id,
          number,
          dir,
          title: input.title,
          kind: input.kind,
          verification,
          files: [...EXERCISE_FILES],
        }
      },
    }),

    revealHint: tool({
      description:
        "Reveal the learner's next hint for an exercise, when they ask for one. Hints come only from here, in order (1 of 3, 2 of 3, then the last, which costs half the exercise's XP and waits for the learner's yes). Returns the hint text, done when all three are out, or an error.",
      inputSchema: z.object({
        exerciseId: z.string().min(1).describe("The id from createExercise's result"),
        level: z.union([z.literal(1), z.literal(2), z.literal(3)]).describe("the next hint level for this exercise"),
      }),
      execute: async ({ exerciseId, level }) => revealHint(db, userId, exerciseId, level),
    }),

    recordResult: tool({
      description:
        "Record a result for XP. For an exercise or boss: call after the learner pastes passing cargo output, with its exerciseId; the server reads the pasted output, so passed and firstTry are ignored. For a check question: call when the learner answers, with the lessonId and passed (max 3 XP-earning checks per lesson). Returns xp, awarded (with a reason when not), total, level and streak.",
      inputSchema: RecordResultInputSchema,
      execute: async (input) => recordResult(db, userId, input, opts.now?.() ?? new Date()),
    }),

    startReview: tool({
      description:
        "Start a review set: up to 5 concepts from unlocked modules: started or fading below 80% (most faded first), then concepts with no evidence yet from earlier modules or done lessons. Returns concepts (conceptId, title, moduleId, mastery), or none with a message when nothing is due.",
      inputSchema: z.object({}),
      execute: async () => {
        const concepts = await reviewSet(db, userId, opts.now?.() ?? new Date(), backbone)
        return concepts.length ? { concepts } : { concepts, message: NOTHING_DUE }
      },
    }),

    recordReview: tool({
      description:
        "Record the learner's answer to one review question, with a conceptId from startReview and whether the answer was right. Only the first review of a concept each UTC day counts toward mastery. Returns counted and the concept's mastery, or an error.",
      inputSchema: z.object({
        conceptId: z.string().min(1).describe("A conceptId from startReview"),
        correct: z.boolean().describe("Whether the learner's answer was right"),
      }),
      execute: async (input) => recordReview(db, userId, input, opts.now?.() ?? new Date(), backbone),
    }),

    recordCodeReview: tool({
      description:
        "Call first in Code review mode, when the learner pastes Rust code and asks for a review. Pass their code as pasted and, if it is for an exercise, its exerciseId from createExercise. The server counts .clone() and .unwrap() calls and non-empty lines and keeps only those counts (never the code). Returns clones, unwraps and lines, or an error.",
      inputSchema: z.object({
        exerciseId: z.string().min(1).optional().describe("The exercise this code is for, from createExercise's result"),
        code: z.string().max(20_000).describe("The learner's Rust code exactly as pasted, at most 20,000 characters"),
      }),
      execute: async ({ exerciseId, code }) => {
        try {
          const { clones, unwraps, lines } = await saveCodeReview(db, userId, { exerciseId, code })
          return { clones, unwraps, lines }
        } catch (e) {
          return { error: e instanceof Error ? e.message : String(e) }
        }
      },
    }),

    completeLesson: tool({
      description:
        "Mark a lesson from the learner's current plan as done, with the evidence (e.g. tests 5/5). Returns the next position.",
      inputSchema: z.object({
        lessonId: z.string().min(1),
        evidence: z.string().min(1).describe("What shows the lesson is done"),
      }),
      execute: async ({ lessonId }) => {
        const current = await getCurrentPlan(db, userId)
        if (!current) return { ok: false as const, error: "The learner has no plan yet." }
        const inPlan = current.plan.modules.some((m) => m.lessons.some((l) => l.id === lessonId))
        if (!inPlan) {
          return { ok: false as const, error: `Lesson "${lessonId}" is not in the learner's current plan.` }
        }
        await completeLesson(db, userId, lessonId)
        const next = await currentPosition(db, userId)
        return {
          ok: true as const,
          next: next ? { moduleId: next.moduleId, lessonId: next.lesson.id, title: next.lesson.title } : null,
        }
      },
    }),
  }
}

export type TutorTools = ReturnType<typeof tutorTools>
