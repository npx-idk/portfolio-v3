import { randomUUID } from "node:crypto"
import { and, asc, desc, eq, notInArray, sql } from "drizzle-orm"
import type { UIMessage } from "ai"
import { capHeadTail, type CargoResult } from "./cargo-output"
import type { Db } from "./db/client"
import { attempt, chatMessage, chatThread, learnerNote, lessonProgress } from "./db/schema"
import { currentPosition, getCurrentPlan } from "./plan"
import { UserFacingError } from "./user-error"

const NOTE_MAX = 280

export type RecentAttempt = {
  lessonId: string | null
  status: string
  createdAt: Date
  codes: string[]
}

/**
 * The attempt.status column only allows pass/fail/compile_error. A CargoResult
 * with status "unknown" is stored as "fail"; the original result (including
 * its kind and "unknown" status) is preserved in the summary jsonb.
 */
export async function saveAttempt(
  db: Db,
  userId: string,
  input: { lessonId: string | null; result: CargoResult; raw: string; source?: "paste" | "cli" },
): Promise<string> {
  const id = randomUUID()
  const status = input.result.status === "unknown" ? "fail" : input.result.status
  await db.insert(attempt).values({
    id,
    userId,
    lessonId: input.lessonId,
    source: input.source ?? "paste",
    status,
    summary: input.result,
    // First 30k + last 10k characters: keeps the closing summary of a long paste.
    raw: capHeadTail(input.raw),
  })
  return id
}

export async function recentAttempts(db: Db, userId: string, limit = 5): Promise<RecentAttempt[]> {
  const rows = await db
    .select()
    .from(attempt)
    .where(eq(attempt.userId, userId))
    .orderBy(desc(attempt.createdAt))
    .limit(limit)
  return rows.map((r) => {
    const diagnostics = (r.summary as CargoResult | null)?.diagnostics ?? []
    const codes = [...new Set(diagnostics.map((d) => d.code).filter((c): c is string => !!c))]
    return { lessonId: r.lessonId, status: r.status, createdAt: r.createdAt, codes }
  })
}

export async function listNotes(db: Db, userId: string): Promise<{ id: string; text: string }[]> {
  return db
    .select({ id: learnerNote.id, text: learnerNote.text })
    .from(learnerNote)
    .where(eq(learnerNote.userId, userId))
    .orderBy(learnerNote.createdAt)
}

/** Trims; rejects empty or over 280 chars; an exact duplicate returns the existing id. */
export async function addNote(db: Db, userId: string, text: string): Promise<string> {
  const trimmed = text.trim()
  if (!trimmed) throw new UserFacingError("Note is empty.")
  if (trimmed.length > NOTE_MAX) throw new UserFacingError(`Note is longer than ${NOTE_MAX} characters.`)
  const [existing] = await db
    .select({ id: learnerNote.id })
    .from(learnerNote)
    .where(and(eq(learnerNote.userId, userId), eq(learnerNote.text, trimmed)))
    .limit(1)
  if (existing) return existing.id
  const id = randomUUID()
  await db.insert(learnerNote).values({ id, userId, text: trimmed })
  return id
}

/**
 * Replaces one of the user's notes with trimmed text of 1-280 characters.
 * Another user's note id (or a missing one) is "Note not found." and changes nothing.
 */
export async function updateNote(
  db: Db,
  userId: string,
  id: string,
  text: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const trimmed = text.trim()
  if (!trimmed) return { ok: false, error: "Note is empty." }
  if (trimmed.length > NOTE_MAX) return { ok: false, error: `Note is longer than ${NOTE_MAX} characters.` }
  const rows = await db
    .update(learnerNote)
    .set({ text: trimmed })
    .where(and(eq(learnerNote.id, id), eq(learnerNote.userId, userId)))
    .returning({ id: learnerNote.id })
  return rows.length ? { ok: true } : { ok: false, error: "Note not found." }
}

export async function deleteNote(db: Db, userId: string, id: string): Promise<void> {
  await db.delete(learnerNote).where(and(eq(learnerNote.id, id), eq(learnerNote.userId, userId)))
}

export async function getProgress(db: Db, userId: string) {
  const recent = await recentAttempts(db, userId)
  const current = await getCurrentPlan(db, userId)
  if (!current) return { position: null, lessonsDone: 0, lessonsTotal: 0, recent }
  const rows = await db
    .select({ lessonId: lessonProgress.lessonId })
    .from(lessonProgress)
    .where(and(eq(lessonProgress.userId, userId), eq(lessonProgress.status, "done")))
  const done = new Set(rows.map((r) => r.lessonId))
  const lessons = current.plan.modules
    .filter((m) => m.detail === "lessons")
    .flatMap((m) => m.lessons)
  return {
    position: await currentPosition(db, userId),
    lessonsDone: lessons.filter((l) => done.has(l.id)).length,
    lessonsTotal: lessons.length,
    recent,
  }
}

// --- Chat threads: one saved thread per (user, module) ---

/** Safe to call concurrently: insert ... on conflict do nothing, then select. */
export async function getOrCreateThread(
  db: Db,
  userId: string,
  moduleId: string,
): Promise<{ id: string }> {
  await db
    .insert(chatThread)
    .values({ id: randomUUID(), userId, moduleId })
    .onConflictDoNothing({ target: [chatThread.userId, chatThread.moduleId] })
  const [row] = await db
    .select({ id: chatThread.id })
    .from(chatThread)
    .where(and(eq(chatThread.userId, userId), eq(chatThread.moduleId, moduleId)))
  return { id: row.id }
}

async function ownsThread(db: Db, userId: string, threadId: string): Promise<boolean> {
  const rows = await db
    .select({ id: chatThread.id })
    .from(chatThread)
    .where(and(eq(chatThread.id, threadId), eq(chatThread.userId, userId)))
  return rows.length > 0
}

/** Messages in position order; [] if the thread is not this user's. */
export async function loadMessages(
  db: Db,
  userId: string,
  threadId: string,
): Promise<UIMessage[]> {
  const rows = await db
    .select({ message: chatMessage.message })
    .from(chatMessage)
    .where(and(eq(chatMessage.threadId, threadId), eq(chatMessage.userId, userId)))
    .orderBy(asc(chatMessage.position), asc(chatMessage.createdAt), asc(chatMessage.id))
  return rows.map((r) => r.message as UIMessage)
}

/**
 * Upserts by the UIMessage's own id (stored in message_id, unique per thread;
 * the row id is a fresh uuid). position = index in `messages`. After the
 * upsert, the thread's rows whose message_id is not in `messages` are deleted,
 * so the thread matches the array exactly (an empty array clears the thread).
 * Throws if the thread is not this user's. If an id repeats, the last wins.
 */
export async function saveMessages(
  db: Db,
  userId: string,
  threadId: string,
  messages: UIMessage[],
): Promise<void> {
  if (!(await ownsThread(db, userId, threadId))) {
    throw new Error("Thread not found")
  }
  const byId = new Map<string, { message: UIMessage; position: number }>()
  messages.forEach((message, position) => byId.set(message.id, { message, position }))
  const scope = and(eq(chatMessage.threadId, threadId), eq(chatMessage.userId, userId))
  if (byId.size === 0) {
    await db.delete(chatMessage).where(scope)
    return
  }
  await db
    .insert(chatMessage)
    .values(
      [...byId.values()].map(({ message, position }) => ({
        id: randomUUID(),
        userId,
        threadId,
        messageId: message.id,
        message,
        position,
      })),
    )
    .onConflictDoUpdate({
      target: [chatMessage.threadId, chatMessage.messageId],
      set: {
        message: sql`excluded.message`,
        position: sql`excluded.position`,
      },
    })
  await db
    .delete(chatMessage)
    .where(and(scope, notInArray(chatMessage.messageId, [...byId.keys()])))
}

/**
 * The end-of-reply save: upserts `messages` (the history a run started from
 * plus its reply) and never deletes. A run keeps going after the learner
 * stops it, so by the time it ends the thread may hold messages it never saw
 * (a message sent after Stop). Those stay where they are. A message the
 * thread doesn't hold yet goes right after the message before it in
 * `messages`, so a late reply sits after the user message it answers.
 * Positions are renumbered for the whole thread. Throws if the thread is not
 * this user's. If an id repeats, the last wins.
 */
export async function saveReply(
  db: Db,
  userId: string,
  threadId: string,
  messages: UIMessage[],
): Promise<void> {
  if (!(await ownsThread(db, userId, threadId))) {
    throw new Error("Thread not found")
  }
  const byId = new Map<string, UIMessage>()
  for (const m of messages) byId.set(m.id, m)
  if (byId.size === 0) return
  const scope = and(eq(chatMessage.threadId, threadId), eq(chatMessage.userId, userId))
  const stored = await db
    .select({ messageId: chatMessage.messageId, position: chatMessage.position })
    .from(chatMessage)
    .where(scope)
    .orderBy(asc(chatMessage.position), asc(chatMessage.createdAt), asc(chatMessage.id))

  const order = stored.map((r) => r.messageId)
  const incoming = [...byId.keys()]
  incoming.forEach((id, i) => {
    if (order.includes(id)) return
    let at = -1
    for (let j = i - 1; j >= 0 && at === -1; j--) at = order.indexOf(incoming[j])
    order.splice(at + 1, 0, id)
  })
  const position = new Map(order.map((id, i) => [id, i]))

  await db
    .insert(chatMessage)
    .values(
      [...byId.values()].map((message) => ({
        id: randomUUID(),
        userId,
        threadId,
        messageId: message.id,
        message,
        position: position.get(message.id)!,
      })),
    )
    .onConflictDoUpdate({
      target: [chatMessage.threadId, chatMessage.messageId],
      set: {
        message: sql`excluded.message`,
        position: sql`excluded.position`,
      },
    })
  // Messages this run didn't know about keep their place, renumbered.
  for (const row of stored) {
    if (byId.has(row.messageId)) continue
    const next = position.get(row.messageId)!
    if (next !== row.position) {
      await db
        .update(chatMessage)
        .set({ position: next })
        .where(and(scope, eq(chatMessage.messageId, row.messageId)))
    }
  }
}
