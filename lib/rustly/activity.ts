import { and, eq, gte, lt, sql } from "drizzle-orm"
import type { Db } from "./db/client"
import { chatMessage, chatThread, settings } from "./db/schema"
import { UserFacingError } from "./user-error"

export type Activity = {
  /** UTC yyyy-mm-dd with at least one learner message, ascending. */
  sessionDays: string[]
  sessionsTotal: number
  /** Sessions in the current ISO week (Mon-Sun, UTC) against the goal. */
  thisWeek: { done: number; goal: number }
  timeSpentMinutes: number
  /** 84 days ending today (UTC), oldest first. */
  grid: { date: string; level: 0 | 1 | 2 | 3 | 4 }[]
}

export const WEEKLY_GOAL_DEFAULT = 5
export const GOAL_ERROR = "Pick 1 to 7 sessions a week."
const GRID_DAYS = 84
const DAY_MS = 86_400_000
const GAP_CAP_MIN = 10
const GAP_IDLE_MIN = 30

const dayOf = (d: Date) => d.toISOString().slice(0, 10)
const dayMs = (day: string) => Date.parse(`${day}T00:00:00Z`)

function levelFor(n: number): 0 | 1 | 2 | 3 | 4 {
  if (n <= 0) return 0
  if (n <= 2) return 1
  if (n <= 5) return 2
  if (n <= 10) return 3
  return 4
}

/** Pure: everything the dashboard shows about activity, from message timestamps. */
export function activityFrom(
  messages: { role: "user" | "assistant"; at: Date }[],
  goal: number,
  today: string,
): Activity {
  const perDay = new Map<string, number>()
  for (const m of messages) {
    if (m.role !== "user") continue
    const d = dayOf(m.at)
    perDay.set(d, (perDay.get(d) ?? 0) + 1)
  }
  const sessionDays = [...perDay.keys()].sort()

  // ISO week, UTC: Monday through Sunday.
  const t = dayMs(today)
  const sinceMonday = (new Date(t).getUTCDay() + 6) % 7
  const weekStart = dayOf(new Date(t - sinceMonday * DAY_MS))
  const weekEnd = dayOf(new Date(t + (6 - sinceMonday) * DAY_MS))
  const done = sessionDays.filter((d) => d >= weekStart && d <= weekEnd).length

  const times = messages.map((m) => m.at.getTime()).sort((x, y) => x - y)
  let minutes = 0
  for (let i = 1; i < times.length; i++) {
    const gap = (times[i] - times[i - 1]) / 60_000
    if (gap <= GAP_IDLE_MIN) minutes += Math.min(gap, GAP_CAP_MIN)
  }

  const grid = Array.from({ length: GRID_DAYS }, (_, i) => {
    const date = dayOf(new Date(t - (GRID_DAYS - 1 - i) * DAY_MS))
    return { date, level: levelFor(perDay.get(date) ?? 0) }
  })

  return {
    sessionDays,
    sessionsTotal: sessionDays.length,
    thisWeek: { done, goal },
    timeSpentMinutes: Math.round(minutes),
    grid,
  }
}

export async function getWeeklyGoal(db: Db, userId: string): Promise<number> {
  const [row] = await db
    .select({ goal: settings.weeklyGoal })
    .from(settings)
    .where(eq(settings.userId, userId))
  return row?.goal ?? WEEKLY_GOAL_DEFAULT
}

export async function setWeeklyGoal(db: Db, userId: string, goal: number): Promise<void> {
  if (!Number.isInteger(goal) || goal < 1 || goal > 7) throw new UserFacingError(GOAL_ERROR)
  await db
    .insert(settings)
    .values({ userId, weeklyGoal: goal })
    .onConflictDoUpdate({ target: settings.userId, set: { weeklyGoal: goal } })
}

export async function activity(db: Db, userId: string, now: Date = new Date()): Promise<Activity> {
  const [rows, goal] = await Promise.all([
    db
      .select({ role: sql<string | null>`${chatMessage.message}->>'role'`, at: chatMessage.createdAt })
      .from(chatMessage)
      .innerJoin(chatThread, eq(chatMessage.threadId, chatThread.id))
      .where(eq(chatThread.userId, userId)),
    getWeeklyGoal(db, userId),
  ])
  const messages = rows.flatMap((r): { role: "user" | "assistant"; at: Date }[] => {
    const role = r.role
    return role === "user" || role === "assistant" ? [{ role, at: r.at }] : []
  })
  return activityFrom(messages, goal, dayOf(now))
}

/**
 * Sessions this ISO week (Mon-Sun, UTC) against the goal, reading only this
 * week's learner messages. Agrees with activityFrom(...).thisWeek.
 */
export async function weekSessions(
  db: Db,
  userId: string,
  now: Date = new Date(),
): Promise<{ done: number; goal: number }> {
  const t = dayMs(dayOf(now))
  const sinceMonday = (new Date(t).getUTCDay() + 6) % 7
  const weekStart = new Date(t - sinceMonday * DAY_MS)
  const nextWeek = new Date(weekStart.getTime() + 7 * DAY_MS)
  const [rows, goal] = await Promise.all([
    db
      .select({ at: chatMessage.createdAt })
      .from(chatMessage)
      .innerJoin(chatThread, eq(chatMessage.threadId, chatThread.id))
      .where(
        and(
          eq(chatThread.userId, userId),
          sql`${chatMessage.message}->>'role' = 'user'`,
          gte(chatMessage.createdAt, weekStart),
          lt(chatMessage.createdAt, nextWeek),
        ),
      ),
    getWeeklyGoal(db, userId),
  ])
  return { done: new Set(rows.map((r) => dayOf(r.at))).size, goal }
}
