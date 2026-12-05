import {
  consumeStream,
  createAgentUIStreamResponse,
  createUIMessageStream,
  createUIMessageStreamResponse,
  generateId,
  safeValidateUIMessages,
  type LanguageModelUsage,
  type ProviderMetadata,
} from "ai"
import { getUser } from "@/lib/rustly/auth"
import { loadBackbone } from "@/lib/rustly/backbone"
import { getDb } from "@/lib/rustly/db/client"
import { currentPosition, getCurrentPlan } from "@/lib/rustly/plan"
import { CAP_MESSAGE, costUsd, overCap, recordSpend } from "@/lib/rustly/spend"
import { getOrCreateThread, listNotes, recentAttempts, saveMessages } from "@/lib/rustly/store"
import { createTutor, pickModel, type TutorUIMessage } from "@/lib/rustly/tutor/agent"
import { buildSystemPrompt } from "@/lib/rustly/tutor/prompt"
import { tutorTools } from "@/lib/rustly/tutor/tools"

export const runtime = "nodejs"
export const maxDuration = 60

const MAX_INPUT_CHARS = 40_000

const error = (status: number, message: string) => Response.json({ error: message }, { status })

function lastUserIndex(messages: TutorUIMessage[]): number {
  for (let i = messages.length - 1; i >= 0; i--) if (messages[i].role === "user") return i
  return -1
}

function textOf(message: TutorUIMessage | undefined): string {
  return (message?.parts ?? []).map((p) => (p.type === "text" ? p.text : "")).join("")
}

/** Trims the text parts of one message so their total is at most `max` characters. */
function capText(message: TutorUIMessage, max: number): TutorUIMessage {
  let left = max
  const parts = message.parts.map((p) => {
    if (p.type !== "text") return p
    const text = p.text.slice(0, Math.max(0, left))
    left -= text.length
    return text === p.text ? p : { ...p, text }
  })
  return { ...message, parts }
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

  let body: { moduleId?: unknown; messages?: unknown }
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
  const validated = await safeValidateUIMessages<TutorUIMessage>({
    messages: body.messages,
    tools: tutorTools(ctx, backbone),
  })
  if (!validated.success) return error(400, "The chat messages are not valid. Reload the page and try again.")
  if (validated.data.some((m) => m.role === "system")) return error(400, "System messages are not allowed.")

  const messages = [...validated.data]
  const at = lastUserIndex(messages)
  if (at === -1) return error(400, "Send a message to the tutor.")
  messages[at] = capText(messages[at], MAX_INPUT_CHARS)

  // The thread is server-owned: one per (user, module). The client sends the
  // full conversation (including tool approval responses), and the saved
  // thread is replaced with it plus the reply.
  const thread = await getOrCreateThread(db, user.id, moduleId)

  const budget = await overCap(db, user.id)
  if (budget.over) {
    const { reply, response } = capReply(budget.cap)
    await saveMessages(db, user.id, thread.id, [...messages, reply])
    return response
  }

  const [current, position, notes, recent] = await Promise.all([
    getCurrentPlan(db, user.id),
    currentPosition(db, user.id),
    listNotes(db, user.id),
    recentAttempts(db, user.id, 5),
  ])
  const system = buildSystemPrompt({
    backbone,
    moduleId,
    plan: current?.plan ?? null,
    position,
    notes: notes.map((n) => n.text),
    recent,
  })
  const model = pickModel(textOf(messages[at]))
  const agent = createTutor(ctx, { model, system })

  const steps: { usage: LanguageModelUsage; providerMetadata: ProviderMetadata | undefined }[] = []

  return createAgentUIStreamResponse({
    agent,
    uiMessages: messages,
    originalMessages: messages,
    generateMessageId: generateId,
    // No abortSignal, and a second reader on the stream: if the client leaves
    // mid-reply the run still finishes on the server (within maxDuration), so
    // every step reaches onStepEnd and onEnd saves the reply and the spend.
    // Otherwise a disconnect would drop the reply and dodge the spend cap.
    consumeSseStream: consumeStream,
    onStepEnd: (step) => {
      steps.push({ usage: step.usage, providerMetadata: step.providerMetadata })
    },
    onEnd: async ({ messages: final }) => {
      // Save first: a pricing error must never lose the conversation.
      try {
        await saveMessages(db, user.id, thread.id, final)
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
}
