import { memo } from "react"
import ReactMarkdown, { type Components } from "react-markdown"
import remarkGfm from "remark-gfm"
import Mascot from "@/components/mascot/Mascot"
import type { TutorUIMessage } from "@/lib/rustly/tutor/agent"
import PlanCard, { type ModuleInfo } from "./PlanCard"
import ToolCard, { CargoCard, type TutorToolPart } from "./ToolCard"

const markdownComponents: Components = {
  a: ({ href, title, children }) => (
    <a href={href} title={title} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  ),
}

/** Markdown without raw HTML (react-markdown's default), GitHub flavour for tables and lists. */
export const Markdown = memo(function Markdown({ text }: { text: string }) {
  return (
    <div className="r-prose">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
        {text}
      </ReactMarkdown>
    </div>
  )
})

function isToolPart(part: TutorUIMessage["parts"][number]): part is TutorToolPart {
  return part.type.startsWith("tool-")
}

export default function MessageView({
  message,
  modules,
  busy,
  onApproval,
}: {
  message: TutorUIMessage
  modules: ModuleInfo[]
  busy: boolean
  onApproval: (approvalId: string, approved: boolean) => void
}) {
  if (message.role === "user") {
    const text = message.parts.map((p) => (p.type === "text" ? p.text : "")).join("\n\n")
    return (
      <div className="flex flex-col gap-1.5" data-role="user">
        <span className="r-label">You</span>
        <div className="r-user-msg">
          <Markdown text={text} />
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-2" data-role="assistant">
      <div className="flex items-center gap-2">
        <Mascot state="idle" size={18} boil={false} autoBlink={false} />
        <span className="r-label">Tutor</span>
      </div>
      <div className="flex flex-col gap-3">
        {message.parts.map((part, i) => {
          if (part.type === "text") {
            return part.text ? <Markdown key={i} text={part.text} /> : null
          }
          if (part.type === "data-cargo") return <CargoCard key={part.id ?? i} result={part.data} />
          if (!isToolPart(part)) return null
          if (part.type === "tool-draftPlan" && part.state === "approval-requested") {
            const approvalId = part.approval.id
            return (
              <PlanCard
                key={part.toolCallId}
                plan={part.input.plan}
                reason={part.input.reason}
                modules={modules}
                disabled={busy}
                onDecide={(approved) => onApproval(approvalId, approved)}
              />
            )
          }
          return <ToolCard key={part.toolCallId} part={part} />
        })}
      </div>
    </div>
  )
}
