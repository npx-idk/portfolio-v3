import { memo, type ComponentProps, type ReactNode } from "react"
import remarkGfm from "remark-gfm"
import type { BundledLanguage } from "shiki"
import { defaultRehypePlugins, type Components as StreamdownComponents } from "streamdown"
import { CodeBlock, CodeBlockCopyButton } from "@/components/ai-elements/code-block"
import {
  Confirmation,
  ConfirmationAction,
  ConfirmationActions,
  ConfirmationRequest,
} from "@/components/ai-elements/confirmation"
import { Message, MessageContent, MessageResponse } from "@/components/ai-elements/message"
import Mascot from "@/components/mascot/Mascot"
import type { Plan } from "@/lib/rustly/plan"
import type { TutorUIMessage } from "@/lib/rustly/tutor/agent"
import { NOT_RUN } from "@/lib/rustly/tutor/history"
import ExerciseCard from "./ExerciseCard"
import HintCard from "./HintCard"
import { LEARNER_CHANGE_REASON, PlanDiff, type ModuleInfo } from "./PlanCard"
import { PlanChangeApproval } from "./PlanChangeCard"
import { CargoCard, TutorTool, type TutorToolPart } from "./ToolCard"
import TutorReasoning from "./TutorReasoning"

import { Markdown } from "./Markdown"

export { Markdown }

type MdNode = { type: string; value?: string; children?: MdNode[] }

/**
 * Raw HTML in model text is shown as the text that was written: a tutor
 * writing `Vec<String>` or `<img onerror=…>` outside backticks gets letters,
 * never an element.
 */
function remarkHtmlAsText() {
  const walk = (node: MdNode) => {
    if (node.type === "html") node.type = "text"
    node.children?.forEach(walk)
  }
  return walk
}

// Streamdown's defaults minus rehype-raw: sanitize and harden still run.
const { raw: _raw, ...safeRehype } = defaultRehypePlugins
void _raw
const tutorRehypePlugins = Object.values(safeRehype)

const SHIKI_ALIASES: Record<string, string> = {
  rs: "rust",
  sh: "bash",
  shell: "bash",
  console: "bash",
}

function codeLanguage(className: string | undefined): BundledLanguage {
  const lang = /language-([\w-]+)/.exec(className ?? "")?.[1]?.toLowerCase()
  // "text" is Shiki's plain language; unknown names fall back to the plain block.
  return (lang ? (SHIKI_ALIASES[lang] ?? lang) : "text") as BundledLanguage
}

function textOf(children: ReactNode): string {
  if (typeof children === "string" || typeof children === "number") return String(children)
  if (Array.isArray(children)) return children.map(textOf).join("")
  return ""
}

function TutorCode({ className, children, ...props }: ComponentProps<"code"> & { node?: unknown }) {
  // Streamdown marks fenced blocks with data-block; everything else is inline code.
  if (!("data-block" in props)) return <code className={className}>{children}</code>
  const code = textOf(children).replace(/\n$/, "")
  return (
    <CodeBlock code={code} language={codeLanguage(className)} className="r-code-block">
      <CodeBlockCopyButton aria-label="Copy code" title="Copy code" />
    </CodeBlock>
  )
}

const tutorComponents: StreamdownComponents = {
  a: ({ href, title, children }) =>
    href ? (
      <a href={href} title={title} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    ) : (
      <span>{children}</span>
    ),
  code: TutorCode,
}

/** The tutor's markdown: no raw HTML, safe links, highlighted code with a copy button. */
export const TutorResponse = memo(function TutorResponse({ text }: { text: string }) {
  return (
    <MessageResponse
      className="r-prose"
      remarkPlugins={[remarkGfm, remarkHtmlAsText]}
      rehypePlugins={tutorRehypePlugins}
      components={tutorComponents}
      controls={false}
      linkSafety={{ enabled: false }}
    >
      {text}
    </MessageResponse>
  )
})

type Part = TutorUIMessage["parts"][number]
type PlanPart = Extract<Part, { type: "tool-draftPlan" }>

function isToolPart(part: Part): part is TutorToolPart {
  return part.type.startsWith("tool-")
}

type Outcome = { tone: "plain" | "error"; mark: string; text: string }

/** What became of an answered (or abandoned) plan, as one line. */
function planOutcome(part: PlanPart): Outcome | null {
  const { approval } = part
  switch (part.state) {
    case "approval-responded":
      return approval?.approved
        ? { tone: "plain", mark: "✓", text: "Plan approved · saving…" }
        : { tone: "plain", mark: "·", text: "You asked for changes to this plan" }
    case "output-available":
      return part.output.saved
        ? { tone: "plain", mark: "✓", text: `Plan approved · saved as version ${part.output.version}` }
        : { tone: "error", mark: "×", text: "Plan approved but not saved · the tutor is fixing it" }
    case "output-error":
      return { tone: "error", mark: "×", text: `Couldn't save the plan · ${part.errorText}` }
    case "output-denied":
      // Denials the server wrote for an unanswered or interrupted plan aren't the learner's words.
      if (approval?.reason === LEARNER_CHANGE_REASON) {
        return { tone: "plain", mark: "·", text: "You asked for changes to this plan" }
      }
      if (approval?.reason === NOT_RUN) {
        return { tone: "plain", mark: "·", text: "Plan not saved · the step was interrupted" }
      }
      return { tone: "plain", mark: "·", text: "Plan not accepted yet" }
    default:
      return null
  }
}

/**
 * The plan card on AI Elements' Confirmation: the plan and the two actions
 * while it waits, then what became of it as one line.
 */
function PlanApproval({
  part,
  modules,
  busy,
  onApproval,
}: {
  part: PlanPart
  modules: ModuleInfo[]
  busy: boolean
  onApproval: (approvalId: string, approved: boolean) => void
}) {
  const { approval, state, input } = part
  if (!approval) return null
  const outcome = planOutcome(part)
  return (
    <Confirmation
      approval={approval}
      state={state}
      role="group"
      aria-label="Proposed plan"
      className="r-confirmation"
      data-state={state}
      data-tone={outcome?.tone}
    >
      <ConfirmationRequest>
        {input && <PlanDiff plan={input.plan} reason={input.reason} modules={modules} />}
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
          onClick={() => onApproval(approval.id, false)}
        >
          Change something
        </ConfirmationAction>
        <ConfirmationAction className="r-btn" disabled={busy} onClick={() => onApproval(approval.id, true)}>
          Approve plan
        </ConfirmationAction>
      </ConfirmationActions>
    </Confirmation>
  )
}

export default function MessageView({
  message,
  modules,
  currentPlan = null,
  busy,
  onApproval,
}: {
  message: TutorUIMessage
  modules: ModuleInfo[]
  /** The learner's saved plan: a waiting plan-change card shows its diff against it. */
  currentPlan?: Plan | null
  busy: boolean
  onApproval: (approvalId: string, approved: boolean, reason?: string) => void
}) {
  if (message.role === "user") {
    const text = message.parts.map((p) => (p.type === "text" ? p.text : "")).join("\n\n")
    return (
      <Message from="user" data-role="user" className="max-w-full gap-1.5">
        <span className="r-label">You</span>
        <MessageContent className="r-user-msg ml-0! w-full text-[15px]">
          <Markdown text={text} />
        </MessageContent>
      </Message>
    )
  }

  const shownHints = new Set<string>()
  return (
    <Message from="assistant" data-role="assistant" className="max-w-full">
      <div className="flex items-center gap-2">
        <Mascot state="idle" size={18} boil={false} autoBlink={false} />
        <span className="r-label">Tutor</span>
      </div>
      <MessageContent className="w-full gap-3 overflow-visible text-[15px]">
        {message.parts.map((part, i) => {
          if (part.type === "text") {
            return part.text ? <TutorResponse key={i} text={part.text} /> : null
          }
          if (part.type === "reasoning") {
            return (
              <TutorReasoning key={i} part={part}>
                <TutorResponse text={part.text} />
              </TutorReasoning>
            )
          }
          if (part.type === "data-cargo") return <CargoCard key={part.id ?? i} result={part.data} />
          if (!isToolPart(part)) return null
          // A plan that broke a backbone rule ran without asking: it shows as a tool call.
          if (part.type === "tool-draftPlan" && part.approval) {
            return (
              <PlanApproval
                key={part.toolCallId}
                part={part}
                modules={modules}
                busy={busy}
                onApproval={onApproval}
              />
            )
          }
          // Likewise a plan change that broke a rule or was declined recently.
          if (part.type === "tool-proposePlanChange" && part.approval) {
            return (
              <PlanChangeApproval
                key={part.toolCallId}
                part={part}
                modules={modules}
                currentPlan={currentPlan}
                busy={busy}
                onApproval={onApproval}
              />
            )
          }
          // A hint is its card: Hint N of 3, and the last one asks first.
          if (part.type === "tool-revealHint") {
            // Two calls that returned the same hint show one card.
            if (part.state === "output-available" && "level" in part.output) {
              const key = `${part.input?.exerciseId}:${part.output.level}`
              if (shownHints.has(key)) return null
              shownHints.add(key)
            }
            return <HintCard key={part.toolCallId} part={part} busy={busy} onApproval={onApproval} />
          }
          // A saved exercise is its card; one still being written or fixed is a tool call.
          if (part.type === "tool-createExercise" && part.state === "output-available" && part.output.saved) {
            return (
              <ExerciseCard
                key={part.toolCallId}
                id={part.output.id}
                title={part.output.title}
                kind={part.output.kind}
                dir={part.output.dir}
                verification={part.output.verification}
                readme={part.input.readme}
              />
            )
          }
          return <TutorTool key={part.toolCallId} part={part} />
        })}
      </MessageContent>
    </Message>
  )
}
