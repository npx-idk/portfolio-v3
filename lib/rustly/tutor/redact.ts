import type { UIMessageChunk } from "ai"
import type { TutorUIMessage } from "./agent"

/** What the browser and the chat history see in place of an exercise's solution and hints. */
export const HIDDEN = "[hidden]"

const TOOL = "createExercise"

/**
 * A createExercise input with the solution and hints hidden (hints come only
 * through revealHint, from the exercise row). Input that isn't an object (raw
 * text the model sent that didn't parse) is hidden whole: it may hold them too.
 */
function redactInput(input: unknown): unknown {
  if (input === undefined || input === null) return input
  if (typeof input !== "object" || Array.isArray(input)) return HIDDEN
  const out: Record<string, unknown> = { ...input }
  if ("solution" in out) out.solution = HIDDEN
  if ("hints" in out) out.hints = [HIDDEN, HIDDEN, HIDDEN]
  return out
}

/**
 * A failed check's Playground output is for the model only (it has it within
 * the run): compiler errors quote lines of the solution.
 */
function redactOutput(output: unknown): unknown {
  if (!output || typeof output !== "object" || !("problem" in output)) return output
  return { ...output, problem: HIDDEN }
}

/** The solution and hint strings in an input, to scrub out of error texts. */
function secretsOf(input: unknown): string[] {
  if (!input || typeof input !== "object") return []
  const { solution, hints } = input as { solution?: unknown; hints?: unknown }
  const all = [solution, ...(Array.isArray(hints) ? hints : [])]
  return all.filter((x): x is string => typeof x === "string" && x !== HIDDEN && x.length > 0)
}

/**
 * An error text with the solution taken out. The AI SDK's invalid-input
 * errors quote the whole input ("Value: {…}" or "Text: …" before
 * "\nError message:"); other errors (e.g. a failed query's params) may quote
 * the solution itself.
 */
function scrubError(text: string, secrets: string[]): string {
  let out = text.replace(/(Value|Text): [\s\S]*\.\nError message:/, `$1: ${HIDDEN}.\nError message:`)
  for (const secret of secrets) {
    out = out.split(secret).join(HIDDEN)
    out = out.split(JSON.stringify(secret).slice(1, -1)).join(HIDDEN)
  }
  return out
}

/**
 * The agent's UI stream with createExercise's solution kept out: the input's
 * text deltas (which spell it out) are dropped, and the full input chunk
 * carries "[hidden]" for the solution and hints. The client builds the part from the full
 * input, so dropping deltas only skips the partial preview.
 */
export function redactExerciseStream(): TransformStream<UIMessageChunk, UIMessageChunk> {
  // createExercise call ids, with the solution and hints once its input is known.
  const calls = new Map<string, string[]>()
  return new TransformStream<UIMessageChunk, UIMessageChunk>({
    transform(chunk, controller) {
      switch (chunk.type) {
        case "tool-input-start":
          if (chunk.toolName === TOOL) calls.set(chunk.toolCallId, [])
          break
        case "tool-input-delta":
          if (calls.has(chunk.toolCallId)) return
          break
        case "tool-input-available":
          if (chunk.toolName === TOOL || calls.has(chunk.toolCallId)) {
            calls.set(chunk.toolCallId, secretsOf(chunk.input))
            controller.enqueue({ ...chunk, input: redactInput(chunk.input) })
            return
          }
          break
        case "tool-input-error":
          if (chunk.toolName === TOOL || calls.has(chunk.toolCallId)) {
            const errorText = scrubError(chunk.errorText, secretsOf(chunk.input))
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
            controller.enqueue({ ...chunk, errorText: scrubError(chunk.errorText, calls.get(chunk.toolCallId) ?? []) })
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
    out.errorText = scrubError(p.errorText, [...secretsOf(p.input), ...secretsOf(p.rawInput)])
  }
  return out as unknown as Part
}

/** The same for saved or loaded messages: createExercise parts get "[hidden]" for the solution and hints. */
export function redactExerciseParts(messages: TutorUIMessage[]): TutorUIMessage[] {
  return messages.map((m) =>
    m.parts.some((p) => p.type === `tool-${TOOL}`) ? { ...m, parts: m.parts.map(redactPart) } : m,
  )
}
