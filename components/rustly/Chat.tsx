"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect, useRef, useState } from "react"
import { useChat } from "@ai-sdk/react"
import { DefaultChatTransport, lastAssistantMessageIsCompleteWithApprovalResponses } from "ai"
import type { StickToBottomContext } from "use-stick-to-bottom"
import { Conversation, ConversationContent, ConversationScrollButton } from "@/components/ai-elements/conversation"
import { Shimmer } from "@/components/ai-elements/shimmer"
import Mascot, { type MascotState } from "@/components/mascot/Mascot"
import { autoReviewAction } from "@/lib/rustly/auto-review"
import type { Plan } from "@/lib/rustly/plan"
import type { TutorUIMessage } from "@/lib/rustly/tutor/agent"
import { awaitingReply, dropEmptyReplies, retryKind, visibleMessages } from "@/lib/rustly/tutor/history"
import MessageView from "./MessageView"
import { LEARNER_CHANGE_REASON, type ModuleInfo } from "./PlanCard"
import Rail, { PhoneRail, type AddNote, type RailData, type UpdateNote } from "./Rail"
import QuickReplies from "./QuickReplies"
import { explainMessage } from "./ToolCard"
import TutorPrompt from "./TutorPrompt"

const HAPPY_MS = 1200

type Reaction = { key: string; kind: "pass" | "trouble" | "lesson" }

/** The mascot-worthy outcome of the newest assistant message, if any. */
function latestReaction(messages: TutorUIMessage[]): Reaction | null {
  const last = messages.at(-1)
  if (!last || last.role !== "assistant") return null
  for (let i = last.parts.length - 1; i >= 0; i--) {
    const part = last.parts[i]
    if (part.type === "tool-completeLesson" && part.state === "output-available" && part.output.ok) {
      return { key: part.toolCallId, kind: "lesson" }
    }
    // The route's parse of a pasted output, at the top of the reply.
    if (part.type === "data-cargo") {
      const { status } = part.data
      const key = part.id ?? `cargo-${last.id}`
      if (status === "pass") return { key, kind: "pass" }
      if (status === "compile_error" || status === "fail") return { key, kind: "trouble" }
      return null
    }
  }
  return null
}

/**
 * The plan card is waiting for an answer. An answered card whose plan hasn't
 * been saved yet ('approval-responded') only locks the composer while that
 * answer is being sent; after an error the composer stays usable, and the
 * server closes off the unsaved call if the learner moves on.
 */
function hasPendingApproval(messages: TutorUIMessage[], sending: boolean): boolean {
  const last = messages.at(-1)
  return !!last?.parts.some(
    (p) => "state" in p && (p.state === "approval-requested" || (sending && p.state === "approval-responded")),
  )
}

/** Route errors arrive as `{"error": "..."}` bodies; stream errors as plain text. */
function readableError(error: Error): string {
  try {
    const body: unknown = JSON.parse(error.message)
    if (body && typeof body === "object" && "error" in body && typeof body.error === "string") {
      return body.error
    }
  } catch {
    // not JSON
  }
  if (/failed to fetch|networkerror|load failed/i.test(error.message)) {
    return "Couldn't reach the tutor. Check your connection and try again."
  }
  // The server masks model and gateway failures as this generic text.
  if (!error.message || error.message === "An error occurred.") {
    return "Something went wrong on the tutor's side. Your message is saved — try again in a moment."
  }
  return error.message
}

export default function Chat({
  moduleId,
  moduleNumber,
  moduleTitle,
  hasPlan,
  currentPlan = null,
  initialMessages,
  away,
  modules,
  rail,
  deleteNote,
  addNote,
  updateNote,
  autoReview = false,
}: {
  moduleId: string
  moduleNumber: number
  moduleTitle: string
  hasPlan: boolean
  /** The saved plan, for the diff on a plan-change card. */
  currentPlan?: Plan | null
  initialMessages: TutorUIMessage[]
  away: boolean
  modules: ModuleInfo[]
  rail: RailData
  deleteNote: (id: string) => Promise<void>
  addNote: AddNote
  updateNote: UpdateNote
  /** The page was opened with ?review=1 (the dashboard's review link). */
  autoReview?: boolean
}) {
  const router = useRouter()
  const [transport] = useState(
    () =>
      new DefaultChatTransport<TutorUIMessage>({
        api: "/api/rustly/tutor",
        // The server owns the thread: send only the newest message (a new user
        // message, or the assistant message carrying plan-card answers).
        prepareSendMessagesRequest: ({ messages, trigger }) => ({
          body: { moduleId, message: messages.at(-1), trigger },
        }),
      }),
  )
  const { messages, sendMessage, addToolApprovalResponse, status, error, regenerate, clearError, stop } =
    useChat<TutorUIMessage>({
      transport,
      // An empty reply saved by an older version is not shown.
      messages: dropEmptyReplies(initialMessages),
      // After the learner answers the plan card, send the answer straight back.
      sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithApprovalResponses,
      // Spend, notes and the current lesson can change during a reply.
      onFinish: () => router.refresh(),
    })

  const [typing, setTyping] = useState(false)
  const [awake, setAwake] = useState(!away)
  const reaction = latestReaction(messages)
  // A pass already on screen when the page loads doesn't replay the celebration.
  const [celebrated, setCelebrated] = useState(() => {
    const r = latestReaction(initialMessages)
    return r?.kind === "pass" ? r.key : null
  })
  const celebrating = reaction?.kind === "pass" && reaction.key !== celebrated

  const busy = status === "submitted" || status === "streaming"

  // The 1.2 s of happy starts once the reply has finished streaming.
  const reactionKey = reaction?.key
  useEffect(() => {
    if (!celebrating || !reactionKey || busy) return
    const t = setTimeout(() => setCelebrated(reactionKey), HAPPY_MS)
    return () => clearTimeout(t)
  }, [celebrating, reactionKey, busy])
  const pending = hasPendingApproval(messages, busy)

  let mascot: MascotState = "idle"
  if (status === "submitted") mascot = "thinking"
  else if (status === "streaming") mascot = "talking"
  else if (typing) mascot = "listening"
  else if (celebrating) mascot = "happy"
  else if (reaction?.kind === "trouble") mascot = "puzzled"
  else if (reaction?.kind === "lesson") mascot = "proud"
  else if (!awake) mascot = "sleepy"

  // The conversation follows new text while the learner is at the bottom and
  // stays put when they scroll up to reread. Their own actions jump to the end.
  const conversation = useRef<StickToBottomContext>(null)
  const toLatest = () => void conversation.current?.scrollToBottom()

  function send(text: string) {
    setAwake(true)
    toLatest()
    if (error) clearError()
    void sendMessage({ text })
  }

  function onTyping(next: boolean) {
    setTyping(next)
    if (next) setAwake(true)
  }

  const railProps = {
    mascot,
    data: rail,
    deleteNote,
    addNote,
    updateNote,
    moduleId,
    startDisabled: busy || pending,
    onStartLesson: () => {
      if (rail.lesson) send(`Let's start the lesson "${rail.lesson.title}".`)
    },
    onStartReview: () => send("Let's do a review."),
  }

  // ?review=1 starts a review once, then leaves the URL so a refresh doesn't repeat it.
  const autoReviewed = useRef(false)
  useEffect(() => {
    const action = autoReviewAction({
      autoReview,
      started: autoReviewed.current,
      reviewDue: !!rail.reviewDue,
      busy,
      pending,
    })
    if (action === "none") return
    autoReviewed.current = true
    if (action === "start") railProps.onStartReview()
    router.replace(`/rustly/learn/${moduleId}`)
    // Runs on mount only: later changes must not start another review.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const placeholder = pending
    ? "Answer the card above first"
    : busy
      ? "The tutor is replying…"
      : "ask the tutor, or paste cargo test output…"

  return (
    <main className="r-chat-page grid min-h-0 w-full flex-1 grid-cols-1 grid-rows-[minmax(0,1fr)] lg:grid-cols-[300px_minmax(0,1fr)]">
      {/* The rail is the left column from lg (pen.dev "Tutor — Chat"); below lg it is the disclosure. */}
      <div className="r-rail-col hidden min-h-0 overflow-y-auto lg:block">
        <Link href="/rustly" className="r-kicker hover:underline">
          ← Course
        </Link>
        <Rail {...railProps} />
      </div>

      <div className="r-chat-col mx-auto flex min-h-0 w-full min-w-0 flex-col px-6">
        <header className="flex shrink-0 items-center gap-4 pt-6 pb-4 lg:hidden">
          <div className="flex flex-1 flex-col gap-1">
            <Link href="/rustly" className="r-label hover:underline">
              ← Course
            </Link>
            <h1 className="r-display text-4xl">
              <span className="r-mono r-muted mr-3 align-middle text-base">
                {String(moduleNumber).padStart(2, "0")}
              </span>
              {moduleTitle}
            </h1>
          </div>
          <Mascot state={mascot} size={40} />
        </header>

        {/* The rail's column is hidden below lg: its buttons and notes live here. */}
        <div className="shrink-0 lg:hidden">
          <PhoneRail {...railProps} />
        </div>

        <Conversation
          contextRef={conversation}
          initial="instant"
          className="r-chat-scroll min-h-0 flex-1"
          aria-live="polite"
          aria-busy={busy}
        >
          <ConversationContent className="gap-5 px-0 pt-7 pb-4">
            {messages.length === 0 && (
              <div className="flex flex-col gap-2 border-y border-[var(--r-rule)] py-8">
                <span className="r-label">Tutor</span>
                <p className="max-w-lg">
                  {hasPlan
                    ? `This is your thread for ${moduleTitle}. Ask anything, or paste what cargo printed and we'll read it together.`
                    : "Say hello. I'll ask a few short questions about what you know and what you want to build, then draft a course for you to approve."}
                </p>
              </div>
            )}
            {visibleMessages(messages, busy).map((m) => (
              <MessageView
                key={m.id}
                message={m}
                modules={modules}
                currentPlan={currentPlan}
                busy={busy}
                onExplain={(code) => send(explainMessage(code))}
                explainDisabled={busy || pending}
                onApproval={(id, approved, reason) => {
                  setAwake(true)
                  toLatest()
                  void addToolApprovalResponse({
                    id,
                    approved,
                    reason: approved ? undefined : (reason ?? LEARNER_CHANGE_REASON),
                  })
                }}
              />
            ))}
            {status === "submitted" && (
              <Shimmer as="p" className="r-label r-shimmer self-start" duration={1.6}>
                Tutor is thinking…
              </Shimmer>
            )}
            {!busy && !error && awaitingReply(messages) && (
              <div role="status" className="r-card flex flex-col gap-2 p-4">
                <p className="font-medium">The tutor hasn&apos;t replied to this yet.</p>
                <p className="r-muted text-sm">The last reply didn&apos;t come through. Your message is saved.</p>
                <div>
                  <button
                    type="button"
                    className="r-btn r-btn-ghost px-3 py-1.5"
                    onClick={() => {
                      setAwake(true)
                      toLatest()
                      void regenerate()
                    }}
                  >
                    Try again
                  </button>
                </div>
              </div>
            )}
            {error && (
              <div role="alert" className="r-card flex flex-col gap-2 p-4">
                <p className="r-error-text font-medium">The tutor couldn&apos;t reply.</p>
                <p className="r-muted text-sm">{readableError(error)}</p>
                <div>
                  <button
                    type="button"
                    className="r-btn r-btn-ghost px-3 py-1.5"
                    onClick={() => {
                      clearError()
                      // No reply or an empty one (a refused call leaves an empty
                      // assistant message): ask again. A partial or tool-only reply
                      // (e.g. a just-approved plan): continue it rather than
                      // throwing it away.
                      void (retryKind(messages) === "regenerate" ? regenerate() : sendMessage())
                    }}
                  >
                    Try again
                  </button>
                </div>
              </div>
            )}
          </ConversationContent>
          <ConversationScrollButton className="r-scroll-latest bottom-3" aria-label="Scroll to the latest message" />
        </Conversation>

        <div className="flex shrink-0 flex-col gap-2.5 pt-2 pb-6">
          <QuickReplies disabled={busy || pending} onSend={send} />
          <TutorPrompt
            disabled={busy || pending}
            status={status}
            placeholder={placeholder}
            onSend={send}
            onStop={() => void stop()}
            onTyping={onTyping}
          />
        </div>
      </div>
    </main>
  )
}
