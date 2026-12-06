import type { UIMessageChunk } from "ai"
import { describe, expect, it } from "vitest"
import { exerciseInput, SECRET_SOLUTION } from "../__fixtures__/exercise"
import type { TutorUIMessage } from "./agent"
import { HIDDEN, redactExerciseParts, redactExerciseStream } from "./redact"

async function pipe(chunks: UIMessageChunk[]): Promise<UIMessageChunk[]> {
  const source = new ReadableStream<UIMessageChunk>({
    start(c) {
      chunks.forEach((x) => c.enqueue(x))
      c.close()
    },
  })
  const out: UIMessageChunk[] = []
  const reader = source.pipeThrough(redactExerciseStream()).getReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return out
    out.push(value)
  }
}

describe("redactExerciseStream", () => {
  it("drops createExercise input deltas and hides the solution in the full input", async () => {
    const input = exerciseInput()
    const json = JSON.stringify(input)
    const out = await pipe([
      { type: "start", messageId: "a1" },
      { type: "tool-input-start", toolCallId: "c1", toolName: "createExercise" },
      { type: "tool-input-delta", toolCallId: "c1", inputTextDelta: json.slice(0, 40) },
      { type: "tool-input-delta", toolCallId: "c1", inputTextDelta: json.slice(40) },
      { type: "tool-input-available", toolCallId: "c1", toolName: "createExercise", input },
      { type: "tool-output-available", toolCallId: "c1", output: { saved: true } },
      { type: "finish" },
    ])
    expect(out.map((c) => c.type)).toEqual([
      "start",
      "tool-input-start",
      "tool-input-available",
      "tool-output-available",
      "finish",
    ])
    expect(JSON.stringify(out)).not.toContain("SECRET-SOLUTION")
    expect(JSON.stringify(out)).not.toContain("SECRET-HINT")
    const available = out.find((c) => c.type === "tool-input-available") as {
      input: { solution: string; hints: string[]; title: string }
    }
    expect(available.input.solution).toBe(HIDDEN)
    expect(available.input.hints).toEqual([HIDDEN, HIDDEN, HIDDEN])
    expect(available.input.title).toBe(input.title)
  })

  it("hides the solution in a tool-input-error chunk", async () => {
    const out = await pipe([
      { type: "tool-input-start", toolCallId: "c1", toolName: "createExercise" },
      { type: "tool-input-error", toolCallId: "c1", toolName: "createExercise", input: { solution: SECRET_SOLUTION }, errorText: "bad" },
    ])
    expect(JSON.stringify(out)).not.toContain("SECRET-SOLUTION")
  })

  it("scrubs the solution out of error texts (invalid input, failed execution)", async () => {
    const input = exerciseInput({ slug: "Not Kebab" })
    const validation = `Invalid input for tool createExercise: Type validation failed: Value: ${JSON.stringify(input)}.\nError message: slug: kebab-case`
    const parse = `Invalid input for tool createExercise: JSON parsing failed: Text: {"solution": "${SECRET_SOLUTION}\n.\nError message: Unexpected end`
    const out = await pipe([
      { type: "tool-input-start", toolCallId: "c1", toolName: "createExercise" },
      { type: "tool-input-error", toolCallId: "c1", toolName: "createExercise", input, errorText: validation },
      { type: "tool-input-start", toolCallId: "c2", toolName: "createExercise" },
      { type: "tool-input-error", toolCallId: "c2", toolName: "createExercise", input: "{", errorText: parse },
      { type: "tool-input-start", toolCallId: "c3", toolName: "createExercise" },
      { type: "tool-input-available", toolCallId: "c3", toolName: "createExercise", input: exerciseInput() },
      { type: "tool-output-error", toolCallId: "c3", errorText: `Failed query: insert … params: ${SECRET_SOLUTION}` },
    ])
    expect(JSON.stringify(out)).not.toContain("SECRET-SOLUTION")
    expect(JSON.stringify(out)).not.toContain("SECRET-HINT")
    const first = out[1] as { errorText: string }
    expect(first.errorText).toContain("slug: kebab-case")
  })

  it("hides a failed check's Playground output (it can quote the solution)", async () => {
    const out = await pipe([
      { type: "tool-input-start", toolCallId: "c1", toolName: "createExercise" },
      { type: "tool-input-available", toolCallId: "c1", toolName: "createExercise", input: exerciseInput() },
      {
        type: "tool-output-available",
        toolCallId: "c1",
        output: { saved: false, problem: "error: --> src/lib.rs:2\n  a + b // SECRET-SOLUTION-7f3a" },
      },
    ])
    expect(JSON.stringify(out)).not.toContain("SECRET-SOLUTION")
    expect((out[2] as { output: unknown }).output).toEqual({ saved: false, problem: HIDDEN })
  })

  it("leaves other tools' chunks alone", async () => {
    const chunks: UIMessageChunk[] = [
      { type: "tool-input-start", toolCallId: "c2", toolName: "explainErrorCode" },
      { type: "tool-input-delta", toolCallId: "c2", inputTextDelta: '{"code":"E0382"}' },
      { type: "tool-input-available", toolCallId: "c2", toolName: "explainErrorCode", input: { code: "E0382" } },
      { type: "text-delta", id: "t", delta: "hi" },
    ]
    expect(await pipe(chunks)).toEqual(chunks)
  })
})

describe("redactExerciseParts", () => {
  it("hides the solution in a stored createExercise part, and leaves the rest", () => {
    const messages: TutorUIMessage[] = [
      { id: "u1", role: "user", parts: [{ type: "text", text: "give me an exercise" }] },
      {
        id: "a1",
        role: "assistant",
        parts: [
          { type: "step-start" },
          {
            type: "tool-createExercise",
            toolCallId: "c1",
            state: "output-available",
            input: exerciseInput(),
            output: {
              saved: true,
              id: "ex1",
              number: 1,
              dir: "01-ownership-moves",
              title: "Moves",
              kind: "implement",
              verification: "verified",
              files: ["Cargo.toml", "README.md", "src/lib.rs", "tests/check.rs"],
            },
          },
          { type: "text", text: "Here you go." },
        ],
      } as TutorUIMessage,
    ]
    const out = redactExerciseParts(messages)
    expect(JSON.stringify(out)).not.toContain("SECRET-SOLUTION")
    expect(JSON.stringify(out)).not.toContain("SECRET-HINT")
    const part = out[1].parts[1] as { input: { solution: string; hints: string[]; readme: string } }
    expect(part.input.solution).toBe(HIDDEN)
    expect(part.input.hints).toEqual([HIDDEN, HIDDEN, HIDDEN])
    expect(part.input.readme).toBe(exerciseInput().readme)
    expect(out[0]).toBe(messages[0])
    expect(out[1].parts[2]).toEqual({ type: "text", text: "Here you go." })
    // The input is not mutated.
    expect((messages[1].parts[1] as { input: { solution: string } }).input.solution).toBe(SECRET_SOLUTION)
  })
})

describe("redactExerciseParts errors", () => {
  it("scrubs the solution out of a stored part's errorText and rawInput", () => {
    const input = exerciseInput()
    const messages = [
      {
        id: "a1",
        role: "assistant",
        parts: [
          {
            type: "tool-createExercise",
            toolCallId: "c1",
            state: "output-error",
            input: undefined,
            rawInput: input,
            errorText: `Type validation failed: Value: ${JSON.stringify(input)}.\nError message: bad`,
          },
          {
            type: "tool-createExercise",
            toolCallId: "c2",
            state: "output-error",
            input,
            errorText: `Failed query params: ${SECRET_SOLUTION}`,
          },
          {
            type: "tool-createExercise",
            toolCallId: "c3",
            state: "output-available",
            input,
            output: { saved: false, problem: "a + b // SECRET-SOLUTION-7f3a" },
          },
        ],
      },
    ] as unknown as TutorUIMessage[]
    expect(JSON.stringify(redactExerciseParts(messages))).not.toContain("SECRET-SOLUTION")
    expect(JSON.stringify(redactExerciseParts(messages))).not.toContain("SECRET-HINT")
  })
})

describe("revealHint", () => {
  it("is left alone: its output carries the revealed hint", () => {
    const msg = {
      id: "a1",
      role: "assistant",
      parts: [
        {
          type: "tool-revealHint",
          toolCallId: "c1",
          state: "output-available",
          input: { exerciseId: "ex1" },
          output: { level: 1, text: "Think about +", finalHint: false },
        },
      ],
    } as TutorUIMessage
    expect(redactExerciseParts([msg])).toEqual([msg])
  })
})

describe("reasoning in a createExercise step", () => {
  const thinking = "I'll write the solution as a + b SECRET-SOLUTION-THOUGHT"

  it("stream: drops the reasoning of a step that calls createExercise", async () => {
    const out = await pipe([
      { type: "start", messageId: "a1" },
      { type: "start-step" },
      { type: "reasoning-start", id: "r1" },
      { type: "reasoning-delta", id: "r1", delta: thinking },
      { type: "reasoning-end", id: "r1" },
      { type: "tool-input-start", toolCallId: "c1", toolName: "createExercise" },
      { type: "tool-input-available", toolCallId: "c1", toolName: "createExercise", input: exerciseInput() },
      { type: "tool-output-available", toolCallId: "c1", output: { saved: true } },
      { type: "finish-step" },
      { type: "finish" },
    ])
    expect(JSON.stringify(out)).not.toContain("SECRET-SOLUTION")
    expect(out.map((c) => c.type)).toEqual([
      "start",
      "start-step",
      "tool-input-start",
      "tool-input-available",
      "tool-output-available",
      "finish-step",
      "finish",
    ])
  })

  it("stream: keeps a step's reasoning, in order, when the step has no createExercise", async () => {
    const steps: UIMessageChunk[] = [
      { type: "start-step" },
      { type: "reasoning-start", id: "r1" },
      { type: "reasoning-delta", id: "r1", delta: "the user moved a String" },
      { type: "reasoning-delta", id: "r1", delta: ", so explain E0382" },
      { type: "reasoning-end", id: "r1" },
      { type: "text-start", id: "t1" },
      { type: "text-delta", id: "t1", delta: "Here's why." },
      { type: "text-end", id: "t1" },
      { type: "finish-step" },
    ]
    const out = await pipe([
      { type: "start", messageId: "a1" },
      // First step makes the exercise (its reasoning goes), the second keeps its own.
      { type: "start-step" },
      { type: "reasoning-start", id: "r0" },
      { type: "reasoning-delta", id: "r0", delta: thinking },
      { type: "reasoning-end", id: "r0" },
      { type: "tool-input-start", toolCallId: "c1", toolName: "createExercise" },
      { type: "tool-input-available", toolCallId: "c1", toolName: "createExercise", input: exerciseInput() },
      { type: "finish-step" },
      ...steps,
      { type: "finish" },
    ])
    expect(JSON.stringify(out)).not.toContain("SECRET-SOLUTION")
    const reasoning = out.filter((c) => c.type.startsWith("reasoning-"))
    expect(reasoning).toEqual(steps.filter((c) => c.type.startsWith("reasoning-")))
    expect(out.at(-1)).toEqual({ type: "finish" })
  })

  it("stream: flushes held reasoning if the stream ends without finish-step", async () => {
    const out = await pipe([
      { type: "start-step" },
      { type: "reasoning-start", id: "r1" },
      { type: "reasoning-delta", id: "r1", delta: "thinking" },
    ])
    expect(out.map((c) => c.type)).toEqual(["start-step", "reasoning-start", "reasoning-delta"])
  })

  it("parts: drops reasoning in a step with a createExercise part, keeps it in other steps", () => {
    const messages = [
      {
        id: "a1",
        role: "assistant",
        parts: [
          { type: "step-start" },
          { type: "reasoning", text: thinking, state: "done" },
          {
            type: "tool-createExercise",
            toolCallId: "c1",
            state: "output-available",
            input: exerciseInput(),
            output: { saved: false, problem: "x" },
          },
          { type: "step-start" },
          { type: "reasoning", text: "now explain the task", state: "done" },
          { type: "text", text: "Here you go." },
        ],
      },
      {
        id: "a2",
        role: "assistant",
        parts: [{ type: "step-start" }, { type: "reasoning", text: "just a question", state: "done" }, { type: "text", text: "Sure." }],
      },
    ] as TutorUIMessage[]
    const out = redactExerciseParts(messages)
    expect(JSON.stringify(out)).not.toContain("SECRET-SOLUTION")
    expect(out[0].parts.map((p) => p.type)).toEqual(["step-start", "tool-createExercise", "step-start", "reasoning", "text"])
    expect(out[0].parts[3]).toMatchObject({ text: "now explain the task" })
    expect(out[1]).toBe(messages[1])
  })
})

describe("redactExerciseParts: recordCodeReview code (fix 6)", () => {
  const code = "fn secret_marker() {\n    let y = x.clone();\n\n    y\n}"
  const message = (state: string, extra: Record<string, unknown> = {}): TutorUIMessage =>
    ({
      id: "a1",
      role: "assistant",
      parts: [
        { type: "step-start" },
        { type: "tool-recordCodeReview", toolCallId: "cr1", state, input: { exerciseId: "e1", code }, ...extra },
        { type: "text", text: "One clone to drop." },
      ],
    }) as unknown as TutorUIMessage

  it("replaces the code with a line count and keeps the rest", () => {
    const [out] = redactExerciseParts([message("output-available", { output: { clones: 1, unwraps: 0, lines: 4 } })])
    expect(JSON.stringify(out)).not.toContain("secret_marker")
    expect(out.parts[1]).toMatchObject({
      type: "tool-recordCodeReview",
      input: { exerciseId: "e1", code: "[5 lines of code]" },
      output: { clones: 1, unwraps: 0, lines: 4 },
    })
    expect(out.parts[2]).toEqual({ type: "text", text: "One clone to drop." })
  })

  it("also for an input error: rawInput and the error text that quotes it", () => {
    const errorText = `Invalid input for tool recordCodeReview: Type validation failed: Value: ${JSON.stringify({ code })}.\nError message: too long`
    const [out] = redactExerciseParts([message("output-error", { input: undefined, rawInput: { code }, errorText })])
    expect(JSON.stringify(out)).not.toContain("secret_marker")
    expect(out.parts[1]).toMatchObject({ rawInput: { code: "[5 lines of code]" } })
  })
})
