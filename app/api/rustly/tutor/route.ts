import {
  consumeStream,
  createAgentUIStream,
  createUIMessageStream,
  createUIMessageStreamResponse,
  generateId,
  safeValidateUIMessages,
  type LanguageModelUsage,
  type ProviderMetadata,
} from "ai"
import { getUser } from "@/lib/rustly/auth"
import { loadBackbone } from "@/lib/rustly/backbone"
import { getDb, type Db } from "@/lib/rustly/db/client"
import { currentPosition, getCurrentPlan, type Plan } from "@/lib/rustly/plan"
import { conceptMastery } from "@/lib/rustly/mastery"
import { changeKey, diffPlans, planSignals, recordDeclined } from "@/lib/rustly/plan-change"
import { reviewSet } from "@/lib/rustly/review"
import { CAP_MESSAGE, costUsd, overCap, recordSpend } from "@/lib/rustly/spend"
import { parseCargoOutput, type CargoResult } from "@/lib/rustly/cargo-output"
import {
  getOrCreateThread,
  listNotes,
  loadMessages,
  recentAttempts,
  saveAttempt,
  saveMessages,
  saveReply,
} from "@/lib/rustly/store"
import { createTutor, pickModel, resolveModel, type TutorUIMessage } from "@/lib/rustly/tutor/agent"
import { describeModelError } from "@/lib/rustly/tutor/errors"
import {
  dropEmptyReplies,
  mergeIncoming,
  NOT_RUN,
  resolveOrphanedToolCalls,
  UNANSWERED,
} from "@/lib/rustly/tutor/history"
import {
  compactResult,
  MESSAGE_HEAD,
  MESSAGE_TAIL,
  pasteForModel,
  splitPaste,
  type Paste,
} from "@/lib/rustly/tutor/paste"
import { buildSystemPrompt } from "@/lib/rustly/tutor/prompt"
import { redactExerciseParts, redactExerciseStream } from "@/lib/rustly/tutor/redact"
import { tutorTools } from "@/lib/rustly/tutor/tools"

export const runtime = "nodejs"
// An exercise turn: a large tool input, a Playground run (up to 20 s, twice) and a final text step.
export const maxDuration = 300

const error = (status: number, message: string) => Response.json({ error: message }, { status })

const START_FAILED =
  "The tutor couldn't start a reply. Your message is saved — try again in a moment."
const OUT_OF_DATE =
  "This chat has newer messages from another tab or device. Reload the page to see them, then send again."

function textOf(message: TutorUIMessage | undefined): string {
  return (message?.parts ?? []).map((p) => (p.type === "text" ? p.text : "")).join("")
}

/**
 * Caps a message's text at 30k head + 10k tail characters (the end of a long
 * paste holds its summary). Several text parts become one.
 */
function capText(message: TutorUIMessage, head = MESSAGE_HEAD, tail = MESSAGE_TAIL): TutorUIMessage {
  const text = textOf(message)
  if (text.length <= head + tail) return message
  const capped = `${text.slice(0, head)}\n[… ${text.length - head - tail} characters cut …]\n${text.slice(text.length - tail)}`
  const at = message.parts.findIndex((p) => p.type === "text")
  const parts: TutorUIMessage["parts"] = message.parts.filter((p) => p.type !== "text")
  parts.splice(at, 0, { type: "text", text: capped })
  return { ...message, parts }
}

/**
 * The model's copy of a user message: pasted output is replaced by the
 * server's parse plus a head + tail excerpt. `full` is the message's full
 * text when the stored copy was capped (the newest message).
 */
function forModel(
  message: TutorUIMessage,
  full?: { paste: Paste; result: CargoResult } | null,
): TutorUIMessage {
  if (message.role !== "user") return message
  const found = full ?? (() => {
    const paste = splitPaste(textOf(message))
    return paste ? { paste, result: parseCargoOutput(paste.output) } : null
  })()
  if (!found) return message
  const parts = message.parts.filter((p) => p.type !== "text")
  return { ...message, parts: [{ type: "text", text: pasteForModel(found.paste, found.result) }, ...parts] }
}

/** Puts `chunk` into the stream right after its `start` chunk. */
function insertAfterStart<T extends { type: string }>(chunk: T) {
  let done = false
  return new TransformStream<T, T>({
    transform(c, controller) {
      controller.enqueue(c)
      if (!done && c.type === "start") {
        done = true
        controller.enqueue(chunk)
      }
    },
    flush(controller) {
      if (!done) controller.enqueue(chunk)
    },
  })
}

type ChangeInput = { plan: Plan; reason: string; trigger: string }

/**
 * Records each plan change the learner declined in the message they just
 * answered. The decision and the proposal both come from the server's copy
 * (the stored message with the client's answers merged in); denials the
 * server wrote itself (unanswered, interrupted) aren't the learner's.
 * Idempotent per tool call, so a resent answer is recorded once.
 */
async function recordDeclines(db: Db, userId: string, sent: TutorUIMessage, stored: TutorUIMessage | undefined) {
  if (sent.role !== "assistant" || stored?.id !== sent.id) return
  const declined = stored.parts.filter(
    (p) =>
      p.type === "tool-proposePlanChange" &&
      p.approval?.approved === false &&
      p.approval.reason !== UNANSWERED &&
      p.approval.reason !== NOT_RUN,
  )
  if (declined.length === 0) return
  const current = await getCurrentPlan(db, userId)
  if (!current) return
  for (const p of declined) {
    if (p.type !== "tool-proposePlanChange") continue
    const input = p.input as ChangeInput | undefined
    if (!input?.plan) continue
    const diff = diffPlans(current.plan, input.plan)
    await recordDeclined(db, userId, {
      key: changeKey(diff),
      diff,
      reason: input.reason,
      trigger: input.trigger,
      toolCallId: p.toolCallId,
    })
  }
}

/** AI Gateway reports the step's cost (USD) in providerMetadata.gateway.cost, as a string or number. */
function gatewayCost(meta: ProviderMetadata | undefined): number | undefined {
  const raw = meta?.gateway?.cost
  if (raw === undefined || raw === null || raw === "") return undefined
  const n = typeof raw === "number" ? raw : typeof raw === "string" ? Number(raw) : NaN
  return Number.isFinite(n) ? n : undefined
}

/** AI SDK 7 usage → spend.ts usage. inputTokens already includes cache reads. */
function toSpendUsage(u: LanguageModelUsage) {
  return {
    inputTokens: u.inputTokens,
    outputTokens: u.outputTokens,
    cachedInputTokens: u.inputTokenDetails?.cacheReadTokens,
  }
}

function capReply(cap: number) {
  const text = CAP_MESSAGE(cap)
  const reply: TutorUIMessage = { id: generateId(), role: "assistant", parts: [{ type: "text", text }] }
  const stream = createUIMessageStream<TutorUIMessage>({
    execute: ({ writer }) => {
      writer.write({ type: "start", messageId: reply.id })
      writer.write({ type: "text-start", id: "cap" })
      writer.write({ type: "text-delta", id: "cap", delta: text })
      writer.write({ type: "text-end", id: "cap" })
      writer.write({ type: "finish", finishReason: "stop" })
    },
  })
  return { reply, response: createUIMessageStreamResponse({ stream }) }
}

export async function POST(req: Request): Promise<Response> {
  const user = await getUser()
  if (!user) return error(401, "Sign in to talk to the tutor.")

  let body: { moduleId?: unknown; message?: unknown; trigger?: unknown }
  try {
    body = await req.json()
  } catch {
    return error(400, "The request body must be JSON.")
  }

  const backbone = loadBackbone()
  const moduleId = body.moduleId
  if (typeof moduleId !== "string" || !backbone.modules.some((m) => m.id === moduleId)) {
    return error(400, "Unknown module. Pick a module from the course.")
  }

  const db = await getDb()
  const ctx = { db, userId: user.id, moduleId }
  // The client sends only its newest message; the server owns the thread.
  const validated = await safeValidateUIMessages<TutorUIMessage>({
    messages: body.message === undefined ? undefined : [body.message],
    tools: tutorTools(ctx, backbone),
  })
  if (!validated.success) return error(400, "The chat message is not valid. Reload the page and try again.")
  const [sent] = validated.data
  if (sent.role === "system") return error(400, "System messages are not allowed.")
  const sentText = sent.role === "user" ? textOf(sent) : ""
  const incoming = sent.role === "user" ? capText(sent) : sent

  const thread = await getOrCreateThread(db, user.id, moduleId)
  // Empty replies (a failed or blank model turn) are never part of the history.
  const loaded = dropEmptyReplies((await loadMessages(db, user.id, thread.id)) as TutorUIMessage[])
  const merged = mergeIncoming(loaded, incoming, {
    regenerate: body.trigger === "regenerate-message",
  })
  if (!merged.ok) return error(409, OUT_OF_DATE)
  // Plan-card calls left without a result (not in the last message) are
  // closed off, so the history is always one the AI SDK accepts.
  // An exercise's solution lives only in its exercise row: the history (and
  // so the model's copy) has it hidden. Nothing older has one; this is a
  // second line of defence.
  const history = redactExerciseParts(resolveOrphanedToolCalls(merged.messages))

  try {
    // The learner's "Keep my plan" answers: not re-proposed for 7 days.
    await recordDeclines(db, user.id, sent, history.at(-1))

    const budget = await overCap(db, user.id)
    if (budget.over) {
      const { reply, response } = capReply(budget.cap)
      // The cap reply follows the learner's message; an approval answered in
      // it can no longer run, so it is closed off before saving.
      await saveMessages(db, user.id, thread.id, resolveOrphanedToolCalls([...history, reply]))
      return response
    }

    // Saved before the model call: the learner's message survives a failed or
    // timed-out run. onEnd saves again with the reply.
    await saveMessages(db, user.id, thread.id, history)

    // The current plan and the mastery map are read once per turn and shared
    // by the position, the plan signals and the Review due line.
    const current = await getCurrentPlan(db, user.id)
    const plan = current?.plan ?? null
    const [position, notes, recent, mastery] = await Promise.all([
      currentPosition(db, user.id, current),
      listNotes(db, user.id),
      recentAttempts(db, user.id, 5),
      conceptMastery(db, user.id, new Date(), backbone, plan),
    ])

    // Pasted output is parsed here, from the full text, never by the model.
    const paste = sent.role === "user" ? splitPaste(sentText) : null
    const parsed = paste ? { paste, result: parseCargoOutput(paste.output) } : null
    if (parsed && merged.isNew) {
      await saveAttempt(db, user.id, {
        lessonId: position?.lesson.id ?? null,
        result: parsed.result,
        raw: parsed.paste.output,
      })
    }
    const cargo = parsed ? compactResult(parsed.result) : null

    // Read after this message's attempt is saved, so a paste can raise a signal.
    const [signals, reviewDue] = await Promise.all([
      current ? planSignals(db, user.id, new Date(), { plan, mastery }) : Promise.resolve([]),
      reviewSet(db, user.id, new Date(), backbone, { map: mastery, plan }, Number.POSITIVE_INFINITY),
    ])

    const system = buildSystemPrompt({
      backbone,
      moduleId,
      plan,
      position,
      notes: notes.map((n) => n.text),
      recent,
      signals,
      reviewDue,
    })
    const lastUser = history.findLast((m) => m.role === "user")
    const model = pickModel(sent.role === "user" ? sentText : textOf(lastUser))
    const agent = createTutor(ctx, { model: resolveModel(model), system })
    const uiMessages = history.map((m) => forModel(m, m.id === sent.id ? parsed : undefined))

    const steps: { usage: LanguageModelUsage; providerMetadata: ProviderMetadata | undefined }[] = []
    const cargoPart = cargo ? { type: "data-cargo" as const, id: `cargo-${sent.id}`, data: cargo } : null

    const stream = await createAgentUIStream({
      agent,
      uiMessages,
      originalMessages: history,
      generateMessageId: generateId,
      // Provider refusals (billing, quota, key) are shown with their reason.
      onError: describeModelError,
      onStepEnd: (step) => {
        steps.push({ usage: step.usage, providerMetadata: step.providerMetadata })
      },
      onEnd: async ({ messages: final }) => {
        // Save first: a pricing error must never lose the conversation.
        try {
          const last = final.at(-1)
          if (cargoPart && last?.role === "assistant" && !last.parts.some((p) => p.type === "data-cargo")) {
            final = [...final.slice(0, -1), { ...last, parts: [cargoPart, ...last.parts] }]
          }
          // Upsert only: a message sent after Stop (while this run kept going)
          // stays. An empty reply isn't saved: the learner's message stays last
          // and the chat offers to try again.
          await saveReply(db, user.id, thread.id, redactExerciseParts(dropEmptyReplies(final)))
        } catch (e) {
          console.error("rustly tutor: saving messages failed", e)
        }
        try {
          const usd = steps.reduce(
            (sum, s) => sum + costUsd(model, toSpendUsage(s.usage), gatewayCost(s.providerMetadata)),
            0,
          )
          if (steps.length > 0) await recordSpend(db, user.id, model, usd)
        } catch (e) {
          console.error("rustly tutor: recording spend failed", e)
        }
      },
    })

    // createExercise's solution never reaches the browser: its input deltas
    // are dropped and the full input carries "[hidden]".
    const redacted = stream.pipeThrough(redactExerciseStream())
    return createUIMessageStreamResponse({
      // The parsed output goes to the UI as a data part at the top of the reply.
      stream: cargoPart ? redacted.pipeThrough(insertAfterStart(cargoPart)) : redacted,
      // A second reader on the stream and no abortSignal: if the client leaves
      // mid-reply the run still finishes on the server (within maxDuration),
      // so every step reaches onStepEnd and onEnd saves the reply and the
      // spend. Otherwise a disconnect would drop the reply and dodge the cap.
      consumeSseStream: consumeStream,
    })
  } catch (e) {
    console.error("rustly tutor: starting the reply failed", e)
    try {
      await saveMessages(db, user.id, thread.id, history)
    } catch (saveError) {
      console.error("rustly tutor: saving the message failed", saveError)
    }
    return error(500, START_FAILED)
  }
}
