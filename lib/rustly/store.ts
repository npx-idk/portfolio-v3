import { randomUUID } from "node:crypto"
import { and, desc, eq } from "drizzle-orm"
import type { CargoResult } from "./cargo-output"
import type { Db } from "./db/client"
import { attempt, learnerNote, lessonProgress } from "./db/schema"
import { currentPosition, getCurrentPlan } from "./plan"

const RAW_CAP = 40_000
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
  input: { lessonId: string | null; result: CargoResult; raw: string },
): Promise<string> {
  const id = randomUUID()
  const status = input.result.status === "unknown" ? "fail" : input.result.status
  await db.insert(attempt).values({
    id,
    userId,
    lessonId: input.lessonId,
    source: "paste",
    status,
    summary: input.result,
    raw: input.raw.slice(0, RAW_CAP),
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
  if (!trimmed) throw new Error("Note is empty.")
  if (trimmed.length > NOTE_MAX) throw new Error(`Note is longer than ${NOTE_MAX} characters.`)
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
