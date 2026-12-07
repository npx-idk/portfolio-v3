import { notFound, redirect } from "next/navigation"
import { and, eq, max } from "drizzle-orm"
import Chat from "@/components/rustly/ChatLoader"
import GuestModule from "@/components/rustly/guest/GuestModule"
import type { RustlyUser } from "@/lib/rustly/auth"
import { loadBackbone, type Backbone, type Module } from "@/lib/rustly/backbone"
import { getDb } from "@/lib/rustly/db/client"
import { chatMessage } from "@/lib/rustly/db/schema"
import { weekSessions } from "@/lib/rustly/activity"
import { exerciseInProgress } from "@/lib/rustly/exercise-progress"
import { beatenBosses, conceptMastery, masteryOf, unlockedFrom } from "@/lib/rustly/mastery"
import { currentPosition, getCurrentPlan } from "@/lib/rustly/plan"
import { dueConcepts, REVIEW_SET_SIZE, reviewSeen } from "@/lib/rustly/review"
import { overCap } from "@/lib/rustly/spend"
import { getOrCreateThread, listNotes, loadMessages } from "@/lib/rustly/store"
import type { TutorUIMessage } from "@/lib/rustly/tutor/agent"
import { computeStreak } from "@/lib/rustly/streak"
import { levelFor, passDays, totalXp } from "@/lib/rustly/xp"
import { getViewer } from "@/lib/rustly/viewer"
import { addNoteAction, deleteNoteAction, updateNoteAction } from "./actions"

const AWAY_MS = 2 * 24 * 60 * 60 * 1000

/** True when the thread's newest message is more than two days old. */
function awayLong(last: Date | string | null | undefined): boolean {
  return !!last && Date.now() - new Date(last).getTime() > AWAY_MS
}

export default async function LearnPage({
  params,
  searchParams,
}: {
  params: Promise<{ module: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  // The module id is checked before the session or the database is touched.
  const { module: moduleId } = await params
  const backbone = loadBackbone()
  const mod = backbone.modules.find((m) => m.id === moduleId)
  if (!mod) notFound()

  const viewer = await getViewer()
  if (!viewer) redirect("/rustly/signin")
  if (viewer.kind === "guest") return <GuestModule mod={mod} />
  const { review } = await searchParams
  return <LearnChat user={viewer.user} mod={mod} backbone={backbone} autoReview={review === "1"} />
}

async function LearnChat({
  user,
  mod,
  backbone,
  autoReview,
}: {
  user: RustlyUser
  mod: Module
  backbone: Backbone
  autoReview: boolean
}) {
  const db = await getDb()
  const now = new Date()
  const thread = await getOrCreateThread(db, user.id, mod.id)
  const plan = await getCurrentPlan(db, user.id)
  const [messages, position, budget, notes, xpTotal, [latest], mastery, beaten, seen, exercise, days, week] = await Promise.all([
    loadMessages(db, user.id, thread.id),
    currentPosition(db, user.id, plan),
    overCap(db, user.id),
    listNotes(db, user.id),
    totalXp(db, user.id),
    db
      .select({ at: max(chatMessage.createdAt) })
      .from(chatMessage)
      .where(and(eq(chatMessage.threadId, thread.id), eq(chatMessage.userId, user.id))),
    conceptMastery(db, user.id, now, backbone, plan?.plan ?? null),
    beatenBosses(db, user.id),
    reviewSeen(db, user.id, plan?.plan ?? null),
    exerciseInProgress(db, user.id, mod.id, now),
    passDays(db, user.id),
    weekSessions(db, user.id, now),
  ])
  const unlocked = unlockedFrom(beaten, backbone)
  const due = dueConcepts(mastery, backbone, unlocked, REVIEW_SET_SIZE, seen)
  const open = unlocked.includes(mod.id)
  const lessonConcepts = new Set(position?.moduleId === mod.id ? position.lesson.concepts : [])
  const positionModule = position
    ? backbone.modules.find((m) => m.id === position.moduleId)
    : undefined

  return (
    <Chat
      key={mod.id}
      moduleId={mod.id}
      moduleNumber={mod.number}
      moduleTitle={mod.title}
      hasPlan={plan !== null}
      currentPlan={plan?.plan ?? null}
      initialMessages={messages as TutorUIMessage[]}
      away={awayLong(latest?.at)}
      modules={backbone.modules.map((m) => ({ id: m.id, number: m.number, title: m.title }))}
      rail={{
        lesson:
          position && positionModule
            ? {
                title: position.lesson.title,
                minutes: position.lesson.minutes,
                moduleId: position.moduleId,
                moduleLabel: `Module ${positionModule.number} · ${positionModule.title}`,
              }
            : null,
        spent: budget.spent,
        cap: budget.cap,
        over: budget.over,
        notes,
        xp: { total: xpTotal, ...levelFor(xpTotal) },
        reviewDue: due.length > 0,
        module: {
          number: mod.number,
          total: backbone.modules.length,
          title: mod.title,
          // Same states as the skill map; a locked module's concepts are locked.
          concepts: mod.concepts.map((c) => ({
            id: c.id,
            title: c.title,
            state: open ? masteryOf(mastery, c.id).state : "locked",
            current: lessonConcepts.has(c.id),
          })),
        },
        exercise,
        streak: computeStreak(days, now.toISOString().slice(0, 10)).current,
        week,
      }}
      deleteNote={deleteNoteAction}
      addNote={addNoteAction}
      updateNote={updateNoteAction}
      autoReview={autoReview}
    />
  )
}
