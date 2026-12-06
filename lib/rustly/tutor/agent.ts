import { anthropic } from "@ai-sdk/anthropic"
import { google } from "@ai-sdk/google"
import { isStepCount, ToolLoopAgent, type InferUITools, type LanguageModel, type UIMessage } from "ai"
import type { CargoResult } from "../cargo-output"
import { loadBackbone } from "../backbone"
import { looksLikeOutput } from "./paste"
import { draftPlanApproval, planChangeApproval, revealHintApproval, tutorTools, type TutorContext, type TutorTools } from "./tools"

export type { TutorContext } from "./tools"

export const TEACH_MODEL = "anthropic/claude-sonnet-5-5"
export const ERROR_MODEL = "anthropic/claude-haiku-5-5"
/** Used for every turn when GOOGLE_GENERATIVE_AI_API_KEY is set. Flash, not
 * Pro: a free Gemini key has no Pro quota. */
export const GEMINI_MODEL = "google/gemini-3.8-flash"
export type TutorModelId = typeof TEACH_MODEL | typeof ERROR_MODEL | typeof GEMINI_MODEL

type ModelEnv = Record<string, string | undefined>

/**
 * With a Gemini key: Gemini Flash, called directly with that key. Otherwise
 * Claude — Haiku when the latest user message is pasted compiler, test or
 * program output, Sonnet for teaching (see resolveModel for how it's called).
 */
export function pickModel(lastUserText: string, env: ModelEnv = process.env): TutorModelId {
  if (env.GOOGLE_GENERATIVE_AI_API_KEY?.trim()) return GEMINI_MODEL
  return looksLikeOutput(lastUserText) ? ERROR_MODEL : TEACH_MODEL
}

/**
 * "google/…" ids go straight to Google. "anthropic/…" ids go straight to
 * Anthropic when ANTHROPIC_API_KEY is set. Anything else is an AI Gateway
 * model string.
 */
export function resolveModel(id: TutorModelId | string, env: ModelEnv = process.env): string | LanguageModel {
  if (id.startsWith("google/")) return google(id.slice("google/".length))
  if (id.startsWith("anthropic/") && env.ANTHROPIC_API_KEY?.trim()) return anthropic(id.slice("anthropic/".length))
  return id
}

export const MAX_STEPS = 8

export function createTutor(
  ctx: TutorContext,
  opts: { model: string | LanguageModel; system: string },
) {
  const backbone = loadBackbone()
  return new ToolLoopAgent({
    model: opts.model,
    // One system message with an Anthropic cache breakpoint; the gateway
    // forwards provider options keyed by the provider name. The tools are sent
    // before the system prompt, so they sit inside the cached prefix too.
    instructions: {
      role: "system",
      content: opts.system,
      providerOptions: { anthropic: { cacheControl: { type: "ephemeral" } } },
    },
    // Gemini sends thought summaries, which the chat shows as folded
    // reasoning. Other providers ignore the google key.
    providerOptions: { google: { thinkingConfig: { includeThoughts: true } } },
    tools: tutorTools(ctx, backbone),
    toolApproval: {
      draftPlan: draftPlanApproval(ctx, backbone),
      proposePlanChange: planChangeApproval(ctx, backbone),
      revealHint: revealHintApproval(ctx),
    },
    stopWhen: isStepCount(MAX_STEPS),
    // One retry for a flaky network or a 5xx; quota and billing refusals fail
    // fast and the chat shows why.
    maxRetries: 1,
  })
}

export type Tutor = ReturnType<typeof createTutor>

/** Data parts the route adds to a reply. `cargo`: the server's parse of a pasted output (compacted). */
export type TutorDataParts = { cargo: CargoResult }
export type TutorUIMessage = UIMessage<unknown, TutorDataParts, InferUITools<TutorTools>>
