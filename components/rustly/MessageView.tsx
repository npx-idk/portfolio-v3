import { memo, type ComponentProps, type ReactNode } from "react"
import ReactMarkdown, { type Components } from "react-markdown"
import remarkGfm from "remark-gfm"
import type { BundledLanguage } from "shiki"
import { defaultRehypePlugins, type Components as StreamdownComponents } from "streamdown"
import { CodeBlock, CodeBlockCopyButton } from "@/components/ai-elements/code-block"
import { Message, MessageContent, MessageResponse } from "@/components/ai-elements/message"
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
      <Message from="user" data-role="user" className="max-w-full gap-1.5">
        <span className="r-label">You</span>
        <MessageContent className="r-user-msg ml-0! w-full text-[15px]">
          <Markdown text={text} />
        </MessageContent>
      </Message>
    )
  }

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
      </MessageContent>
    </Message>
  )
}
