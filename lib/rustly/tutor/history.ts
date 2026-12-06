import type { TutorUIMessage } from "./agent"

type Part = TutorUIMessage["parts"][number]
type ToolPart = Extract<Part, { type: `tool-${string}` } | { type: "dynamic-tool" }>

function isToolPart(part: Part): part is ToolPart {
  return part.type === "dynamic-tool" || part.type.startsWith("tool-")
}

export type Merge =
  | { ok: true; messages: TutorUIMessage[]; isNew: boolean }
  | { ok: false }

/**
 * Applies the learner's approval answers from `incoming` onto the stored copy
 * of the same assistant message. The client may only answer approvals; every
 * other part comes from the server's copy (it may be more complete than the
 * client's, e.g. after a dropped stream).
 */
function applyApprovals(stored: TutorUIMessage, incoming: TutorUIMessage): TutorUIMessage {
  const answers = new Map<string, { approved: boolean; reason?: string }>()
  for (const p of incoming.parts) {
    if (isToolPart(p) && p.state === "approval-responded") {
      answers.set(p.approval.id, { approved: p.approval.approved, reason: p.approval.reason })
    }
  }
  const parts = stored.parts.map((p): Part => {
    if (!isToolPart(p) || p.state !== "approval-requested") return p
    const answer = answers.get(p.approval.id)
    if (!answer) return p
    return { ...p, state: "approval-responded", approval: { ...p.approval, ...answer } } as Part
  })
  return { ...stored, parts }
}

/**
 * The server owns the thread. The client sends only its newest message:
 * - a new id is appended;
 * - the id of the stored thread's last message replaces it (a retried user
 *   message, or the assistant message carrying plan-card answers);
 * - "Try again" (`regenerate`) on a user message replaces the assistant
 *   replies after it, and only those;
 * - any other id of an older message means the client is behind (another tab
 *   or device has added messages since): `ok: false`, nothing changes.
 * No other stored message is ever dropped.
 */
export function mergeIncoming(
  stored: TutorUIMessage[],
  incoming: TutorUIMessage,
  opts: { regenerate?: boolean } = {},
): Merge {
  const at = stored.findIndex((m) => m.id === incoming.id)
  if (at === -1) return { ok: true, messages: [...stored, incoming], isNew: true }
  if (at !== stored.length - 1) {
    const repliesOnly = stored.slice(at + 1).every((m) => m.role === "assistant")
    if (opts.regenerate && incoming.role === "user" && stored[at].role === "user" && repliesOnly) {
      return { ok: true, messages: [...stored.slice(0, at), incoming], isNew: false }
    }
    return { ok: false }
  }
  const prev = stored[at]
  if (prev.role !== incoming.role) return { ok: false }
  const next = incoming.role === "assistant" ? applyApprovals(prev, incoming) : incoming
  return { ok: true, messages: [...stored.slice(0, at), next], isNew: false }
}

// Reasons written for orphaned calls of any tool (plan, plan change, last hint…).
export const UNANSWERED = "The learner didn't answer this card; nothing was saved."
export const NOT_RUN = "The learner approved, but the step was interrupted before it ran."
export const INTERRUPTED = "The step was interrupted before it ran; nothing was saved."

/**
 * Tool calls that never got a result, in any message but the last, become a
 * finished denied or failed call; half-streamed calls are dropped. The AI SDK
 * only runs approved tools found in the last message, and refuses a history
 * where a tool call has no result before a later message
 * (MissingToolResultsError), so without this one unanswered plan card would
 * break the thread for good.
 */
export function resolveOrphanedToolCalls(messages: TutorUIMessage[]): TutorUIMessage[] {
  return messages.map((message, i) => {
    if (i === messages.length - 1 || message.role !== "assistant") return message
    let changed = false
    const parts: Part[] = []
    for (const p of message.parts) {
      if (!isToolPart(p)) {
        parts.push(p)
        continue
      }
      switch (p.state) {
        case "input-streaming":
          changed = true
          break
        case "input-available":
          changed = true
          parts.push({ ...p, state: "output-error", errorText: INTERRUPTED } as Part)
          break
        case "approval-requested":
        case "approval-responded": {
          // An approved call that never ran saved nothing either: say so.
          const reason = p.state === "approval-responded" && !p.approval.approved ? p.approval.reason : undefined
          changed = true
          parts.push({
            ...p,
            state: "output-denied",
            approval: { id: p.approval.id, approved: false, reason: reason ?? (p.state === "approval-requested" ? UNANSWERED : NOT_RUN) },
          } as Part)
          break
        }
        default:
          parts.push(p)
      }
    }
    return changed ? { ...message, parts } : message
  })
}

/** An assistant message with nothing to show: no text, reasoning, tool call or data. */
function isEmptyReply(m: TutorUIMessage): boolean {
  if (m.role !== "assistant") return false
  return !m.parts.some((p) => {
    if (p.type === "text" || p.type === "reasoning") return p.text.trim() !== ""
    return isToolPart(p) || p.type.startsWith("data-")
  })
}

/**
 * Removes empty assistant messages. A failed or empty model reply must not be
 * saved or shown as if the tutor had answered: the learner's message then
 * stays last, and the chat offers to try again.
 */
export function dropEmptyReplies(messages: TutorUIMessage[]): TutorUIMessage[] {
  return messages.filter((m) => !isEmptyReply(m))
}

/** The learner's latest message has no reply yet (e.g. after a failure and a reload). */
export function awaitingReply(messages: TutorUIMessage[]): boolean {
  return dropEmptyReplies(messages).at(-1)?.role === "user"
}

/**
 * What "Try again" should do: ask again when the reply is missing or empty,
 * or continue a partial reply that has content (e.g. a just-approved plan).
 */
export function retryKind(messages: TutorUIMessage[]): "regenerate" | "continue" {
  return awaitingReply(messages) ? "regenerate" : "continue"
}

/** Messages to render: empty replies hidden, except the one streaming in now. */
export function visibleMessages(messages: TutorUIMessage[], busy: boolean): TutorUIMessage[] {
  const last = messages.length - 1
  return messages.filter((m, i) => (busy && i === last) || !isEmptyReply(m))
}
