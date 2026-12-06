import {
  Confirmation,
  ConfirmationAction,
  ConfirmationActions,
  ConfirmationRequest,
} from "@/components/ai-elements/confirmation"
import type { TutorUIMessage } from "@/lib/rustly/tutor/agent"
import { NOT_RUN } from "@/lib/rustly/tutor/history"
import { Markdown } from "./Markdown"

/** The denial reason sent when the learner presses "Not yet". */
export const NOT_YET_REASON = "The learner wants to keep the last hint hidden for now."

type Part = TutorUIMessage["parts"][number]
export type HintPart = Extract<Part, { type: "tool-revealHint" }>

function HintText({ level, text }: { level: number; text: string }) {
  return (
    <section className="r-card flex flex-col gap-2 p-4" aria-label={`Hint ${level} of 3`} data-hint-level={level}>
      <span className="r-label">Hint {level} of 3</span>
      <Markdown text={text} />
    </section>
  )
}

function Line({ mark, text, error }: { mark: string; text: string; error?: boolean }) {
  return (
    <p className="r-confirmation-line" data-tone={error ? "error" : "plain"}>
      <span aria-hidden="true">{mark}</span> {text}
    </p>
  )
}

/**
 * A revealed hint as "Hint N of 3" and its text. The last hint waits behind
 * AI Elements' Confirmation (it costs half the exercise's XP), then shows the
 * hint, or says it stayed hidden.
 */
export default function HintCard({
  part,
  busy,
  onApproval,
}: {
  part: HintPart
  busy: boolean
  onApproval: (approvalId: string, approved: boolean, reason?: string) => void
}) {
  const { approval, state } = part
  if (state === "input-streaming" || state === "input-available") return <Line mark="·" text="Getting a hint…" />
  if (state === "output-available") {
    const out = part.output
    if ("level" in out) return <HintText level={out.level} text={out.text} />
    if ("done" in out) return <Line mark="·" text="All three hints are already out" />
    return <Line mark="×" text={out.error} error />
  }
  if (state === "output-error") return <Line mark="×" text={`Couldn't get the hint · ${part.errorText}`} error />
  if (!approval) return null
  return (
    <Confirmation
      approval={approval}
      state={state}
      role="group"
      aria-label="Last hint"
      className="r-confirmation"
      data-state={state}
    >
      <ConfirmationRequest>
        <p>The last hint costs half this exercise&apos;s XP.</p>
      </ConfirmationRequest>
      {state === "approval-responded" && approval.approved && <Line mark="✓" text="Showing the last hint…" />}
      {state === "output-denied" && approval.reason === NOT_RUN ? (
        <Line mark="·" text="The last hint wasn't shown; ask again." />
      ) : (
        (state === "output-denied" || (state === "approval-responded" && !approval.approved)) && (
          <Line mark="·" text="Kept the last hint hidden" />
        )
      )}
      <ConfirmationActions className="flex-wrap self-stretch">
        <ConfirmationAction
          className="r-btn r-btn-ghost"
          disabled={busy}
          onClick={() => onApproval(approval.id, false, NOT_YET_REASON)}
        >
          Not yet
        </ConfirmationAction>
        <ConfirmationAction className="r-btn" disabled={busy} onClick={() => onApproval(approval.id, true)}>
          Show the last hint
        </ConfirmationAction>
      </ConfirmationActions>
    </Confirmation>
  )
}
