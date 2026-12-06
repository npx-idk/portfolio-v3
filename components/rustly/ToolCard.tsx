import { Tool, ToolContent, ToolHeader, ToolInput, ToolOutput } from "@/components/ai-elements/tool"
import type { CargoResult, Diagnostic } from "@/lib/rustly/cargo-output"
import type { TutorUIMessage } from "@/lib/rustly/tutor/agent"
import { resultLabel } from "@/lib/rustly/xp-label"

type Part = TutorUIMessage["parts"][number]
export type TutorToolPart = Extract<Part, { type: `tool-${string}` }>

type Tone = "plain" | "error" | "busy"

/** "E0382 · borrow of moved value · src/main.rs:5" */
function describeDiagnostic(d: Diagnostic): string {
  const message = d.message.replace(/:\s*`[^`]*`\s*$/, "")
  const where = d.file ? `${d.file}${d.line ? `:${d.line}` : ""}` : null
  return [d.code, message, where].filter(Boolean).join(" · ")
}

const RUNNING: Record<string, string> = {
  getProgress: "Checking your progress…",
  getLearnerNotes: "Reading your notes…",
  saveLearnerNote: "Saving a note…",
  searchCurriculum: "Searching the course…",
  explainErrorCode: "Looking up the error…",
  draftPlan: "Drafting your plan…",
  proposePlanChange: "Updating your plan…",
  completeLesson: "Marking the lesson done…",
  createExercise: "Writing an exercise and checking it on the Rust Playground…",
  recordResult: "Recording your result…",
  startReview: "Picking concepts to review…",
  recordReview: "Recording your review…",
  recordCodeReview: "Reading your code…",
}

const FAILED: Record<string, string> = {
  getProgress: "Couldn't check your progress",
  getLearnerNotes: "Couldn't read your notes",
  saveLearnerNote: "Couldn't save the note",
  searchCurriculum: "Couldn't search the course",
  explainErrorCode: "Couldn't look up the error",
  draftPlan: "Couldn't save the plan",
  proposePlanChange: "Couldn't update the plan",
  completeLesson: "Couldn't mark the lesson done",
  createExercise: "Couldn't create the exercise",
  recordResult: "Couldn't record the result",
  startReview: "Couldn't start a review",
  recordReview: "Couldn't record the review",
  recordCodeReview: "Couldn't review the code",
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`

/** What the server's parse of a pasted output says, as one short line. */
export function summarizeCargo(r: CargoResult): { tone: Tone; text: string } {
  const errors = r.diagnostics.filter((d) => d.level === "error")
  const more = errors.length > 1 ? ` (+${errors.length - 1} more)` : ""
  if (r.kind === "toolchain") {
    return { tone: "error", text: `Toolchain problem${errors[0] ? ` · ${errors[0].message}` : ""}` }
  }
  if (r.status === "compile_error") {
    return { tone: "error", text: errors[0] ? describeDiagnostic(errors[0]) + more : "Didn't compile" }
  }
  if (r.kind === "test") {
    const total = r.passed + r.failed
    return { tone: r.failed > 0 ? "error" : "plain", text: `Tests · ${r.passed}/${total} passed` }
  }
  if (r.status === "fail") return { tone: "error", text: "The program failed" }
  if (r.status === "pass") return { tone: "plain", text: r.kind === "run" ? "Ran cleanly" : "Built cleanly" }
  return { tone: "plain", text: "Read the output" }
}

/** What one finished tool call says, as one or two short lines. */
function summarize(part: TutorToolPart): { tone: Tone; text: string; detail?: string } | null {
  if (part.state !== "output-available") return null
  switch (part.type) {
    case "tool-saveLearnerNote":
      return part.output.ok
        ? { tone: "plain", text: "Saved a note", detail: part.input.text }
        : { tone: "error", text: "Couldn't save the note", detail: part.output.error }
    case "tool-completeLesson":
      return part.output.ok
        ? {
            tone: "plain",
            text: "Lesson done",
            detail: part.output.next ? `Next: ${part.output.next.title}` : "That was the last planned lesson.",
          }
        : { tone: "error", text: "Couldn't mark the lesson done", detail: part.output.error }
    case "tool-explainErrorCode":
      return {
        tone: "plain",
        text: part.output.found ? `Looked up ${part.input.code}` : `No entry for ${part.input.code}`,
      }
    case "tool-searchCurriculum":
      return { tone: "plain", text: "Searched the course", detail: part.input.query }
    case "tool-getProgress":
      return { tone: "plain", text: "Checked your progress" }
    case "tool-getLearnerNotes":
      return { tone: "plain", text: "Read your notes" }
    case "tool-draftPlan":
      return part.output.saved
        ? { tone: "plain", text: `Plan saved · version ${part.output.version}` }
        : { tone: "plain", text: "The tutor is fixing the plan" }
    case "tool-proposePlanChange":
      if (part.output.saved) return { tone: "plain", text: `Plan updated · version ${part.output.version}` }
      return "declinedRecently" in part.output
        ? { tone: "plain", text: "You kept your plan recently · not asking again yet" }
        : { tone: "plain", text: "The tutor is reworking a plan change" }
    case "tool-createExercise":
      return part.output.saved
        ? { tone: "plain", text: `Exercise ${part.output.dir} ready` }
        : { tone: "plain", text: "The tutor is fixing the exercise" }
    case "tool-recordResult": {
      const out = part.output
      if (out.awarded && "kind" in out) {
        const what = resultLabel(out.kind, out.firstTry, out.finalHintUsed)
        return { tone: "plain", text: `+${out.xp} XP · ${what}`, detail: `${out.total} XP · ${out.level.name}` }
      }
      return { tone: "plain", text: `No XP: ${out.reason ?? "nothing to record"}` }
    }
    case "tool-startReview": {
      const n = part.output.concepts.length
      return n
        ? {
            tone: "plain",
            text: `Review set · ${n} concept${n === 1 ? "" : "s"}`,
            detail: part.output.concepts.map((c) => `${c.title} ${c.mastery}%`).join(" · "),
          }
        : { tone: "plain", text: "Nothing is due for review" }
    }
    case "tool-recordReview": {
      const out = part.output
      if ("error" in out) return { tone: "plain", text: "Couldn't record the review", detail: out.error }
      const what = `${part.input.conceptId} at ${out.mastery}%`
      return { tone: "plain", text: out.counted ? `Review recorded · ${what}` : `Already reviewed today · ${what}` }
    }
    case "tool-recordCodeReview": {
      const out = part.output
      if ("error" in out) return { tone: "plain", text: "Couldn't review the code", detail: out.error }
      return {
        tone: "plain",
        text: `Reviewed ${plural(out.lines, "line")} · ${plural(out.clones, "clone")} · ${plural(out.unwraps, "unwrap")}`,
      }
    }
    default:
      return null
  }
}

/** The friendly line for a tool call in any state. */
export function describeTool(part: TutorToolPart): { tone: Tone; text: string; detail?: string } {
  const name = part.type.slice("tool-".length)
  switch (part.state) {
    case "input-streaming":
    case "input-available":
    case "approval-responded":
      return { tone: "busy", text: RUNNING[name] ?? "Working…" }
    case "output-error":
      return { tone: "error", text: FAILED[name] ?? "A tool failed", detail: part.errorText }
    case "output-denied":
      return { tone: "plain", text: name === "draftPlan" ? "Plan not accepted yet" : "Skipped" }
    case "approval-requested":
      return { tone: "busy", text: "Waiting for you" }
    default:
      return summarize(part) ?? { tone: "plain", text: "Done" }
  }
}

function hasInput(input: unknown): boolean {
  return !!input && typeof input === "object" && Object.keys(input).length > 0
}

/**
 * A tool call on AI Elements' Tool: the friendly line and the tool's name in
 * the header, its input and result folded away beneath.
 */
export function TutorTool({ part }: { part: TutorToolPart }) {
  const name = part.type.slice("tool-".length)
  const { tone, text, detail } = describeTool(part)
  const output = part.state === "output-available" ? part.output : undefined
  const errorText = part.state === "output-error" ? part.errorText : undefined
  return (
    <Tool className="r-tool-card mb-0" data-tool={name} data-tone={tone}>
      <ToolHeader
        type={part.type}
        state={part.state}
        title={
          <span className="flex min-w-0 flex-wrap items-baseline gap-x-2 text-left">
            <span>{text}</span>
            <span className="r-tool-name">{name}</span>
          </span>
        }
      />
      <ToolContent>
        {detail && !errorText && <p className="r-muted px-4 pt-3 text-sm">{detail}</p>}
        {/* An exercise's input holds its hints: not shown before the learner asks.
            A code review's input is the learner's own paste: not repeated. */}
        {name !== "createExercise" && name !== "recordCodeReview" && hasInput(part.input) && (
          <ToolInput input={part.input} />
        )}
        <ToolOutput output={output} errorText={errorText} />
      </ToolContent>
    </Tool>
  )
}

/** The parsed pasted output at the top of a reply (a `data-cargo` part from the route). */
export function CargoCard({ result }: { result: CargoResult }) {
  const { tone, text } = summarizeCargo(result)
  return <ToolLine name="cargo" tone={tone} text={text} />
}

function ToolLine({ name, tone, text, detail }: { name: string; tone: Tone; text: string; detail?: string }) {
  return (
    <div className="r-tool" data-tone={tone} data-tool={name}>
      <span className="r-tool-mark" aria-hidden="true">
        {tone === "error" ? "×" : tone === "busy" ? "·" : "✓"}
      </span>
      <span className="min-w-0">
        <span className="block">{text}</span>
        {detail && <span className="r-muted block truncate">{detail}</span>}
      </span>
    </div>
  )
}
