import type { UIMessageChunk } from "ai"
import type { TutorUIMessage } from "./agent"

/** What the browser and the chat history see in place of an exercise's solution. */
export const HIDDEN = "[hidden]"

const TOOL = "createExercise"

/**
 * A createExercise input with the solution hidden. Input that isn't an object
 * (raw text the model sent that didn't parse) is hidden whole: it may hold
 * the solution too.
 */
function redactInput(input: unknown): unknown {
  if (input === undefined || input === null) return input
  if (typeof input !== "object" || Array.isArray(input)) return HIDDEN
  if (!("solution" in input)) return input
  return { ...input, solution: HIDDEN }
}

/**
 * A failed check's Playground output is for the model only (it has it within
 * the run): compiler errors quote lines of the solution.
 */
function redactOutput(output: unknown): unknown {
  if (!output || typeof output !== "object" || !("problem" in output)) return output
  return { ...output, problem: HIDDEN }
}

function solutionOf(input: unknown): string | undefined {
  const s = input && typeof input === "object" ? (input as { solution?: unknown }).solution : undefined
  return typeof s === "string" && s !== HIDDEN && s.length > 0 ? s : undefined
}

/**
 * An error text with the solution taken out. The AI SDK's invalid-input
 * errors quote the whole input ("Value: {…}" or "Text: …" before
 * "\nError message:"); other errors (e.g. a failed query's params) may quote
 * the solution itself.
 */
function scrubError(text: string, solution: string | undefined): string {
  let out = text.replace(/(Value|Text): [\s\S]*\.\nError message:/, `$1: ${HIDDEN}.\nError message:`)
  if (solution) {
    out = out.split(solution).join(HIDDEN)
    out = out.split(JSON.stringify(solution).slice(1, -1)).join(HIDDEN)
  }
  return out
}

/**
 * The agent's UI stream with createExercise's solution kept out: the input's
 * text deltas (which spell it out) are dropped, and the full input chunk
 * carries "[hidden]" instead. The client builds the part from the full
 * input, so dropping deltas only skips the partial preview.
 */
export function redactExerciseStream(): TransformStream<UIMessageChunk, UIMessageChunk> {
  // createExercise call ids, with the solution once its input is known.
  const calls = new Map<string, string | undefined>()
  return new TransformStream<UIMessageChunk, UIMessageChunk>({
    transform(chunk, controller) {
      switch (chunk.type) {
        case "tool-input-start":
          if (chunk.toolName === TOOL) calls.set(chunk.toolCallId, undefined)
          break
        case "tool-input-delta":
          if (calls.has(chunk.toolCallId)) return
          break
        case "tool-input-available":
          if (chunk.toolName === TOOL || calls.has(chunk.toolCallId)) {
            calls.set(chunk.toolCallId, solutionOf(chunk.input))
            controller.enqueue({ ...chunk, input: redactInput(chunk.input) })
            return
          }
          break
        case "tool-input-error":
          if (chunk.toolName === TOOL || calls.has(chunk.toolCallId)) {
            const errorText = scrubError(chunk.errorText, solutionOf(chunk.input))
            controller.enqueue({ ...chunk, input: redactInput(chunk.input), errorText })
            return
          }
          break
        case "tool-output-available":
          if (calls.has(chunk.toolCallId)) {
            controller.enqueue({ ...chunk, output: redactOutput(chunk.output) })
            return
          }
          break
        case "tool-output-error":
          if (calls.has(chunk.toolCallId)) {
            controller.enqueue({ ...chunk, errorText: scrubError(chunk.errorText, calls.get(chunk.toolCallId)) })
            return
          }
          break
      }
      controller.enqueue(chunk)
    },
  })
}

type Part = TutorUIMessage["parts"][number]

function redactPart(part: Part): Part {
  if (part.type !== `tool-${TOOL}`) return part
  const p = part as Part & { input?: unknown; rawInput?: unknown; errorText?: unknown }
  const out: Record<string, unknown> = { ...p }
  if ("input" in p) out.input = redactInput(p.input)
  if ("rawInput" in p) out.rawInput = redactInput(p.rawInput)
  if ("output" in p) out.output = redactOutput(p.output)
  if (typeof p.errorText === "string") {
    out.errorText = scrubError(p.errorText, solutionOf(p.input) ?? solutionOf(p.rawInput))
  }
  return out as unknown as Part
}

/** The same for saved or loaded messages: createExercise parts get "[hidden]" for the solution. */
export function redactExerciseParts(messages: TutorUIMessage[]): TutorUIMessage[] {
  return messages.map((m) =>
    m.parts.some((p) => p.type === `tool-${TOOL}`) ? { ...m, parts: m.parts.map(redactPart) } : m,
  )
}
