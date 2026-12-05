import { isStepCount, ToolLoopAgent, type InferUITools, type LanguageModel, type UIMessage } from "ai"
import type { CargoResult } from "../cargo-output"
import { loadBackbone } from "../backbone"
import { looksLikeOutput } from "./paste"
import { draftPlanApproval, tutorTools, type TutorContext, type TutorTools } from "./tools"

export type { TutorContext } from "./tools"

export const TEACH_MODEL = "anthropic/claude-sonnet-5-5"
export const ERROR_MODEL = "anthropic/claude-haiku-5-5"
export type TutorModelId = typeof TEACH_MODEL | typeof ERROR_MODEL

/** Haiku when the latest user message is pasted compiler, test or program output. */
export function pickModel(lastUserText: string): TutorModelId {
  return looksLikeOutput(lastUserText) ? ERROR_MODEL : TEACH_MODEL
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
    tools: tutorTools(ctx, backbone),
    toolApproval: { draftPlan: draftPlanApproval(backbone) },
    stopWhen: isStepCount(MAX_STEPS),
  })
}

export type Tutor = ReturnType<typeof createTutor>

/** Data parts the route adds to a reply. `cargo`: the server's parse of a pasted output (compacted). */
export type TutorDataParts = { cargo: CargoResult }
export type TutorUIMessage = UIMessage<unknown, TutorDataParts, InferUITools<TutorTools>>
