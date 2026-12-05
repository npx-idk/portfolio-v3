import { tool, type ToolApprovalStatus } from "ai"
import { z } from "zod"
import { loadBackbone, type Backbone } from "../backbone"
import { parseCargoOutput, type CargoResult } from "../cargo-output"
import { lookupErrorCode, searchCorpus } from "../corpus"
import type { Db } from "../db/client"
import {
  completeLesson,
  currentPosition,
  getCurrentPlan,
  PlanSchema,
  savePlanVersion,
  validatePlan,
  type Plan,
} from "../plan"
import { addNote, getProgress, listNotes, saveAttempt } from "../store"

export type TutorContext = { db: Db; userId: string; moduleId: string }

const MAX_DIAGNOSTICS = 5
const MAX_LESSON_HITS = 5

const draftPlanInput = z.object({
  plan: PlanSchema,
  reason: z.string().min(1).describe("One line on why this plan fits the learner"),
})

/**
 * Approval rule for draftPlan (AI SDK 7 `toolApproval`, which replaces the
 * deprecated tool-level `needsApproval`). A plan that breaks a backbone rule
 * skips the approval card and runs, so execute can hand the violations back
 * to the model; a valid plan waits for the learner.
 */
export function draftPlanApproval(backbone: Backbone = loadBackbone()) {
  return async ({ plan }: { plan: Plan; reason?: string }): Promise<ToolApprovalStatus> =>
    validatePlan(plan, backbone).length === 0 ? "user-approval" : undefined
}

function queryTerms(query: string): string[] {
  return (query.toLowerCase().match(/[a-z0-9_]+/g) ?? []).filter((w) => w.length > 2)
}

export function tutorTools(ctx: TutorContext, backbone: Backbone = loadBackbone()) {
  const { db, userId } = ctx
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

    parseCargoOutput: tool({
      description:
        "Parse pasted cargo/rustc output (build, test or run) into status, per-test results and diagnostics. Saves the attempt against the current lesson.",
      inputSchema: z.object({ text: z.string().describe("The pasted output, verbatim") }),
      execute: async ({ text }): Promise<CargoResult> => {
        const result = parseCargoOutput(text)
        const position = await currentPosition(db, userId)
        await saveAttempt(db, userId, { lessonId: position?.lesson.id ?? null, result, raw: text })
        return { ...result, diagnostics: result.diagnostics.slice(0, MAX_DIAGNOSTICS) }
      },
    }),

    draftPlan: tool({
      description:
        "Propose the learner's plan after onboarding. Every backbone module in order; modules 1-3 with lessons covering every required concept, the rest as outlines. Returns violations if a rule is broken; otherwise the learner approves it.",
      inputSchema: draftPlanInput,
      execute: async ({ plan, reason }) => {
        const violations = validatePlan(plan, backbone)
        if (violations.length > 0) return { saved: false as const, violations }
        const version = await savePlanVersion(db, userId, plan, reason, backbone)
        return { saved: true as const, version }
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
