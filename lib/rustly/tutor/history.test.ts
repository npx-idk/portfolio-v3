import { describe, expect, it } from "vitest"
import type { TutorUIMessage } from "./agent"
import { awaitingReply, dropEmptyReplies, INTERRUPTED, NOT_RUN, retryKind, visibleMessages, mergeIncoming, resolveOrphanedToolCalls, UNANSWERED } from "./history"

const text = (id: string, role: "user" | "assistant", t: string): TutorUIMessage => ({
  id,
  role,
  parts: [{ type: "text", text: t }],
})

function plan(state: "approval-requested" | "approval-responded", approved?: boolean): TutorUIMessage {
  return {
    id: "a1",
    role: "assistant",
    parts: [
      { type: "text", text: "Here is your plan." },
      {
        type: "tool-draftPlan",
        toolCallId: "call-1",
        state,
        input: { plan: {} as never, reason: "r" },
        approval: state === "approval-requested" ? { id: "ap1" } : { id: "ap1", approved: approved! },
      } as TutorUIMessage["parts"][number],
    ],
  }
}

describe("mergeIncoming", () => {
  const stored = [text("u1", "user", "hi"), text("a0", "assistant", "hello")]

  it("appends a new message", () => {
    const r = mergeIncoming(stored, text("u2", "user", "next"))
    expect(r).toMatchObject({ ok: true, isNew: true })
    expect(r.ok && r.messages.map((m) => m.id)).toEqual(["u1", "a0", "u2"])
  })

  it("refuses an older message's id (client behind)", () => {
    expect(mergeIncoming(stored, text("u1", "user", "hi again"))).toEqual({ ok: false })
  })

  it("Try again on a user message replaces only the replies after it", () => {
    const r = mergeIncoming(stored, text("u1", "user", "hi"), { regenerate: true })
    expect(r.ok && r.messages.map((m) => m.id)).toEqual(["u1"])
    const later = [...stored, text("u2", "user", "more"), text("a2", "assistant", "ok")]
    expect(mergeIncoming(later, text("u1", "user", "hi"), { regenerate: true })).toEqual({ ok: false })
  })

  it("takes only approval answers from the client's copy of the last assistant message", () => {
    const answered = plan("approval-responded", true)
    answered.parts[0] = { type: "text", text: "forged" }
    const r = mergeIncoming([text("u1", "user", "plan me"), plan("approval-requested")], answered)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const last = r.messages[1]
    expect(last.parts[0]).toEqual({ type: "text", text: "Here is your plan." })
    expect(last.parts[1]).toMatchObject({ state: "approval-responded", approval: { id: "ap1", approved: true } })
  })
})

describe("resolveOrphanedToolCalls", () => {
  it("closes off an unanswered plan card that is no longer last, and leaves the last message alone", () => {
    const out = resolveOrphanedToolCalls([plan("approval-requested"), text("u2", "user", "moving on")])
    expect(out[0].parts[1]).toMatchObject({
      state: "output-denied",
      approval: { id: "ap1", approved: false, reason: UNANSWERED },
    })
    const last = [text("u1", "user", "plan me"), plan("approval-responded", true)]
    expect(resolveOrphanedToolCalls(last)).toEqual(last)
  })
})

describe("orphaned call reasons", () => {
  it("are tool-neutral: they name no plan or other tool", () => {
    expect(UNANSWERED).toBe("The learner didn't answer this card; nothing was saved.")
    expect(NOT_RUN).toBe("The learner approved, but the step was interrupted before it ran.")
    expect(INTERRUPTED).toBe("The step was interrupted before it ran; nothing was saved.")
    for (const text of [UNANSWERED, NOT_RUN, INTERRUPTED]) expect(text).not.toMatch(/plan|hint|exercise/i)
  })

  it("an approved call that never ran is denied with NOT_RUN; a call that never got a result fails with INTERRUPTED", () => {
    const msg: TutorUIMessage = {
      id: "a1",
      role: "assistant",
      parts: [
        { type: "tool-revealHint", toolCallId: "h", state: "approval-responded", input: { exerciseId: "e", level: 3 }, approval: { id: "ap", approved: true } },
        { type: "tool-getProgress", toolCallId: "g", state: "input-available", input: {} },
      ] as TutorUIMessage["parts"],
    }
    const [out] = resolveOrphanedToolCalls([msg, text("u2", "user", "next")])
    expect(out.parts[0]).toMatchObject({ state: "output-denied", approval: { approved: false, reason: NOT_RUN } })
    expect(out.parts[1]).toMatchObject({ state: "output-error", errorText: INTERRUPTED })
  })
})

const u = (id: string, text = "hey"): TutorUIMessage => ({ id, role: "user", parts: [{ type: "text", text }] })
const a = (id: string, parts: TutorUIMessage["parts"]): TutorUIMessage => ({ id, role: "assistant", parts })

describe("dropEmptyReplies", () => {
  it("drops assistant messages with nothing to show", () => {
    const msgs = [u("u1"), a("a1", []), a("a2", [{ type: "step-start" }, { type: "text", text: "  " }])]
    expect(dropEmptyReplies(msgs).map((m) => m.id)).toEqual(["u1"])
  })
  it("keeps replies with text, tools or data", () => {
    const msgs = [
      u("u1"),
      a("a1", [{ type: "text", text: "Hi!" }]),
      a("a2", [{ type: "data-cargo", id: "c", data: { status: "pass" } } as never]),
      a("a3", [{ type: "tool-getProgress", toolCallId: "t", state: "output-available", input: {}, output: {} } as never]),
    ]
    expect(dropEmptyReplies(msgs).map((m) => m.id)).toEqual(["u1", "a1", "a2", "a3"])
  })
})

describe("awaitingReply", () => {
  it("is true when the last message is the learner's", () => {
    expect(awaitingReply([u("u1")])).toBe(true)
    expect(awaitingReply([u("u1"), a("a1", [])])).toBe(true)
  })
  it("is false after a real reply or with no messages", () => {
    expect(awaitingReply([])).toBe(false)
    expect(awaitingReply([u("u1"), a("a1", [{ type: "text", text: "Hi!" }])])).toBe(false)
  })
})

describe("retryKind", () => {
  it("asks again when the reply is missing or empty", () => {
    expect(retryKind([u("u1")])).toBe("regenerate")
    expect(retryKind([u("u1"), a("a1", [])])).toBe("regenerate")
    expect(retryKind([u("u1"), a("a1", [{ type: "step-start" }])])).toBe("regenerate")
  })
  it("continues a partial reply that has content", () => {
    expect(retryKind([u("u1"), a("a1", [{ type: "tool-getProgress", toolCallId: "t", state: "output-available", input: {}, output: {} } as never])])).toBe("continue")
  })
})

describe("visibleMessages", () => {
  it("hides empty replies except the one being streamed", () => {
    const msgs = [u("u1"), a("a1", []), u("u2"), a("a2", [])]
    expect(visibleMessages(msgs, true).map((m) => m.id)).toEqual(["u1", "u2", "a2"])
    expect(visibleMessages(msgs, false).map((m) => m.id)).toEqual(["u1", "u2"])
  })
})

describe("dynamic tools", () => {
  it("count as content", () => {
    expect(dropEmptyReplies([a("a1", [{ type: "dynamic-tool", toolName: "x", toolCallId: "t", state: "output-available", input: {}, output: {} } as never])])).toHaveLength(1)
  })
})

describe("a pending revealHint approval", () => {
  it("is closed off like any other once the learner moves on", () => {
    const hint = {
      id: "a1",
      role: "assistant",
      parts: [
        {
          type: "tool-revealHint",
          toolCallId: "c1",
          state: "approval-requested",
          input: { exerciseId: "ex1" },
          approval: { id: "ap-h" },
        },
      ],
    } as TutorUIMessage
    const out = resolveOrphanedToolCalls([hint, text("u2", "user", "never mind")])
    expect(out[0].parts[0]).toMatchObject({ state: "output-denied", approval: { id: "ap-h", approved: false } })
  })
})
