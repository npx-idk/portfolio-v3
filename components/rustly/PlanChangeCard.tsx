import {
  Confirmation,
  ConfirmationAction,
  ConfirmationActions,
  ConfirmationRequest,
} from "@/components/ai-elements/confirmation"
import type { Lesson, Plan } from "@/lib/rustly/plan"
import { diffPlans, type PlanDiffItem } from "@/lib/rustly/plan-diff"
import type { TutorUIMessage } from "@/lib/rustly/tutor/agent"
import { NOT_RUN } from "@/lib/rustly/tutor/history"
import type { ModuleInfo } from "./PlanCard"

/** The denial reason sent when the learner presses "Keep my plan". */
export const KEEP_PLAN_REASON = "The learner wants to keep their current plan."

const pad = (n: number | undefined) => String(n ?? "").padStart(2, "0")

function lessonLabel(l: Lesson): string {
  return l.kind === "core" ? `${l.title} · ${l.minutes} min` : `${l.title} · ${l.kind} · ${l.minutes} min`
}

/** What changed in a kept lesson, in a few words. */
function changeSummary(before: Lesson, after: Lesson): string {
  const bits: string[] = []
  if (before.minutes !== after.minutes) bits.push(`${before.minutes} → ${after.minutes} min`)
  if (before.kind !== after.kind) bits.push(`${before.kind} → ${after.kind}`)
  if (before.title !== after.title) bits.push(`was “${before.title}”`)
  if (before.goal !== after.goal) bits.push("new goal")
  if (before.exercise !== after.exercise) bits.push("new exercise")
  if (before.concepts.join() !== after.concepts.join()) bits.push("concepts updated")
  return bits.join(", ")
}

function DiffLine({ item, titles }: { item: PlanDiffItem; titles: Map<string, string> }) {
  const title = (id: string) => titles.get(id) ?? id
  switch (item.kind) {
    case "added":
      return (
        <li data-kind="added">
          <span className="r-mono r-muted mr-2" aria-hidden="true">+</span>
          Added: {lessonLabel(item.lesson)}
        </li>
      )
    case "removed":
      return (
        <li data-kind="removed">
          <span className="r-mono r-muted mr-2" aria-hidden="true">−</span>
          Removed: {item.lesson.title}
        </li>
      )
    case "changed":
      return (
        <li data-kind="changed">
          <span className="r-mono r-muted mr-2" aria-hidden="true">~</span>
          Changed: {item.after.title}
          <span className="r-muted"> · {changeSummary(item.before, item.after)}</span>
        </li>
      )
    case "reordered":
      return (
        <li data-kind="reordered">
          <span className="r-mono r-muted mr-2" aria-hidden="true">↕</span>
          New order: {item.after.map(title).join(" → ")}
        </li>
      )
    case "expanded":
      return (
        <li data-kind="expanded">
          <span className="r-mono r-muted mr-2" aria-hidden="true">+</span>
          Planned in {item.lessons.length} {item.lessons.length === 1 ? "lesson" : "lessons"}:{" "}
          {item.lessons.map((l) => l.title).join(", ")}
        </li>
      )
  }
}

/**
 * A plan diff as a short list, grouped by module. `plan` (the plan after the
 * change) supplies lesson titles for reordered ids.
 */
export function PlanChangeList({
  diff,
  modules,
  plan,
}: {
  diff: PlanDiffItem[]
  modules: ModuleInfo[]
  plan?: Plan
}) {
  const titles = new Map((plan?.modules ?? []).flatMap((m) => m.lessons.map((l) => [l.id, l.title] as const)))
  const groups = new Map<string, PlanDiffItem[]>()
  for (const item of diff) groups.set(item.moduleId, [...(groups.get(item.moduleId) ?? []), item])
  if (groups.size === 0) return null
  return (
    <div className="flex flex-col gap-3">
      {[...groups].map(([moduleId, items]) => {
        const mod = modules.find((m) => m.id === moduleId)
        return (
          <div key={moduleId} className="flex flex-col gap-1">
            <h4 className="font-semibold">
              <span className="r-mono r-muted mr-2 text-sm">{pad(mod?.number)}</span>
              {mod?.title ?? moduleId}
            </h4>
            <ul className="flex flex-col gap-0.5 border-l border-[var(--r-rule)] pl-4 text-sm">
              {items.map((item, i) => (
                <DiffLine key={i} item={item} titles={titles} />
              ))}
            </ul>
          </div>
        )
      })}
    </div>
  )
}

type Part = TutorUIMessage["parts"][number]
export type PlanChangePart = Extract<Part, { type: "tool-proposePlanChange" }>
type Outcome = { tone: "plain" | "error"; mark: string; text: string }

/** What became of an answered (or abandoned) change, as one line. */
function changeOutcome(part: PlanChangePart): Outcome | null {
  const { approval } = part
  switch (part.state) {
    case "approval-responded":
      return approval?.approved
        ? { tone: "plain", mark: "✓", text: "Change accepted · updating your plan…" }
        : { tone: "plain", mark: "·", text: "Kept your plan" }
    case "output-available":
      return part.output.saved
        ? { tone: "plain", mark: "✓", text: `Plan updated · version ${part.output.version}` }
        : { tone: "error", mark: "×", text: "Plan not changed · the tutor is looking at why" }
    case "output-error":
      return { tone: "error", mark: "×", text: `Couldn't update the plan · ${part.errorText}` }
    case "output-denied":
      if (approval?.reason === KEEP_PLAN_REASON) return { tone: "plain", mark: "·", text: "Kept your plan" }
      if (approval?.reason === NOT_RUN) {
        return { tone: "plain", mark: "·", text: "Plan not changed · the step was interrupted" }
      }
      return { tone: "plain", mark: "·", text: "Plan not changed" }
    default:
      return null
  }
}

/**
 * The plan-change card on AI Elements' Confirmation: the tutor's one-line
 * reason and the diff against the current plan while it waits, then what
 * became of it as one line.
 */
export function PlanChangeApproval({
  part,
  modules,
  currentPlan,
  busy,
  onApproval,
}: {
  part: PlanChangePart
  modules: ModuleInfo[]
  currentPlan: Plan | null
  busy: boolean
  onApproval: (approvalId: string, approved: boolean, reason?: string) => void
}) {
  const { approval, state, input } = part
  if (!approval) return null
  const outcome = changeOutcome(part)
  const diff = input?.plan && currentPlan ? diffPlans(currentPlan, input.plan) : null
  return (
    <Confirmation
      approval={approval}
      state={state}
      role="group"
      aria-label="Proposed plan change"
      className="r-confirmation"
      data-state={state}
      data-tone={outcome?.tone}
    >
      <ConfirmationRequest>
        {input && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <span className="r-label">Proposed change</span>
              <p>{input.reason}</p>
            </div>
            {diff && <PlanChangeList diff={diff} modules={modules} plan={input.plan} />}
          </div>
        )}
      </ConfirmationRequest>
      {outcome && (
        <p className="r-confirmation-line">
          <span aria-hidden="true">{outcome.mark}</span> {outcome.text}
        </p>
      )}
      <ConfirmationActions className="flex-wrap self-stretch">
        <ConfirmationAction
          className="r-btn r-btn-ghost"
          disabled={busy}
          onClick={() => onApproval(approval.id, false, KEEP_PLAN_REASON)}
        >
          Keep my plan
        </ConfirmationAction>
        <ConfirmationAction className="r-btn" disabled={busy} onClick={() => onApproval(approval.id, true)}>
          Accept change
        </ConfirmationAction>
      </ConfirmationActions>
    </Confirmation>
  )
}
