import { isStepCount, ToolLoopAgent, type InferAgentUIMessage, type LanguageModel } from "ai"
import { loadBackbone } from "../backbone"
import { draftPlanApproval, tutorTools, type TutorContext } from "./tools"

export type { TutorContext } from "./tools"

export const TEACH_MODEL = "anthropic/claude-sonnet-5-5"
export const ERROR_MODEL = "anthropic/claude-haiku-5-5"
export type TutorModelId = typeof TEACH_MODEL | typeof ERROR_MODEL

/** Signs that a message is pasted compiler, test or program output. */
const OUTPUT_PATTERNS = [
  /^\s*(error|warning)(\[E\d{4}\])?: /m,
  /^\s*--> .+:\d+:\d+/m,
  /^\s*(Compiling|Finished|Running) /m,
  /^test result: /m,
  /^running \d+ tests?/m,
  /thread '[^']*' panicked at/,
  /(cargo|rustc|rustup): command not found|command not found: (cargo|rustc|rustup)/,
]

export function pickModel(lastUserText: string): TutorModelId {
  return OUTPUT_PATTERNS.some((re) => re.test(lastUserText)) ? ERROR_MODEL : TEACH_MODEL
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
export type TutorUIMessage = InferAgentUIMessage<Tutor>
