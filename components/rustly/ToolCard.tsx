import type { CargoResult, Diagnostic } from "@/lib/rustly/cargo-output"
import type { TutorUIMessage } from "@/lib/rustly/tutor/agent"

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
  completeLesson: "Marking the lesson done…",
}

const FAILED: Record<string, string> = {
  getProgress: "Couldn't check your progress",
  getLearnerNotes: "Couldn't read your notes",
  saveLearnerNote: "Couldn't save the note",
  searchCurriculum: "Couldn't search the course",
  explainErrorCode: "Couldn't look up the error",
  draftPlan: "Couldn't save the plan",
  completeLesson: "Couldn't mark the lesson done",
}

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
    default:
      return null
  }
}

/** One compact line per tool call. Error red only when something failed. */
export default function ToolCard({ part }: { part: TutorToolPart }) {
  const name = part.type.slice("tool-".length)
  let tone: Tone
  let text: string
  let detail: string | undefined

  if (part.state === "input-streaming" || part.state === "input-available" || part.state === "approval-responded") {
    tone = "busy"
    text = RUNNING[name] ?? "Working…"
  } else if (part.state === "output-error") {
    tone = "error"
    text = FAILED[name] ?? "A tool failed"
    detail = part.errorText
  } else if (part.state === "output-denied") {
    tone = "plain"
    text = name === "draftPlan" ? "Plan not accepted yet" : "Skipped"
  } else if (part.state === "approval-requested") {
    tone = "busy"
    text = "Waiting for you"
  } else {
    const s = summarize(part)
    if (!s) return null
    ;({ tone, text, detail } = s)
  }

  return <ToolLine name={name} tone={tone} text={text} detail={detail} />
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
