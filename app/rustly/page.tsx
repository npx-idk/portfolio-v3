import Link from "next/link"
import { redirect } from "next/navigation"
import { and, eq } from "drizzle-orm"
import Mascot from "@/components/mascot/Mascot"
import GuestCourse from "@/components/rustly/guest/GuestCourse"
import DashboardView from "@/components/rustly/dashboard/DashboardView"
import { stripStates } from "@/components/rustly/dashboard/SkillStrip"
import type { RustlyUser } from "@/lib/rustly/auth"
import { getViewer } from "@/lib/rustly/viewer"
import { activity as loadActivity } from "@/lib/rustly/activity"
import { loadBackbone, type Module } from "@/lib/rustly/backbone"
import { getDb } from "@/lib/rustly/db/client"
import { lessonProgress } from "@/lib/rustly/db/schema"
import { currentPosition, getCurrentPlan } from "@/lib/rustly/plan"
import { badges as loadBadges } from "@/lib/rustly/badges"
import { beatenBosses, conceptMastery, masteryOf, unlockedFrom } from "@/lib/rustly/mastery"
import { recentExercises } from "@/lib/rustly/exercises"
import { dueConcepts, reviewSeen } from "@/lib/rustly/review"
import { computeStreak } from "@/lib/rustly/streak"
import { levelFor, passDays, totalXp, xpStats } from "@/lib/rustly/xp"
import { overCap } from "@/lib/rustly/spend"

/** The design's one-word labels for the skill strip; other modules use the first word of their title. */
const STRIP_LABEL: Record<string, string> = {
  "getting-started": "start",
  "values-types": "types",
  "control-flow-functions": "flow",
  "ownership-borrowing": "own",
  "structs-enums": "structs",
  "error-handling": "errors",
  collections: "coll",
  "traits-generics": "traits",
  lifetimes: "life",
  "final-project": "final",
}
const stripLabel = (m: Module) => STRIP_LABEL[m.id] ?? m.title.split(" ")[0].toLowerCase()

export default async function RustlyPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const viewer = await getViewer()
  if (!viewer) redirect("/rustly/signin")
  if (viewer.kind === "guest") {
    const { code } = await searchParams
    return <GuestCourse code={Array.isArray(code) ? code[0] : code} />
  }
  return <RustlyDashboard user={viewer.user} />
}

async function RustlyDashboard({ user }: { user: RustlyUser }) {
  const db = await getDb()
  const backbone = loadBackbone()
  const now = new Date()
  const current = await getCurrentPlan(db, user.id)

  if (!current) {
    return (
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-8 px-6 py-16">
        <Mascot state="idle" size={96} />
        <div className="flex flex-col gap-3">
          <p className="r-kicker">Rust, today.</p>
          <h1 className="r-display r-headline">Let&apos;s plan your course</h1>
          <p className="r-muted max-w-lg">
            The tutor asks a few questions about what you already know and what you want to
            build, then drafts a plan for {backbone.track}. You approve it before anything starts.
          </p>
        </div>
        <div>
          <Link href="/rustly/learn/getting-started" className="r-btn">
            Start planning
          </Link>
        </div>
        <Link href="/rustly/settings" className="r-kicker hover:underline">
          Settings
        </Link>
      </main>
    )
  }

  const [position, budget, xpTotal, days, recent, earned, mastery, beaten, act, stats, seen, doneRows] =
    await Promise.all([
      currentPosition(db, user.id, current),
      overCap(db, user.id),
      totalXp(db, user.id),
      passDays(db, user.id),
      recentExercises(db, user.id, 5),
      loadBadges(db, user.id),
      conceptMastery(db, user.id, now, backbone, current.plan),
      beatenBosses(db, user.id),
      loadActivity(db, user.id, now),
      xpStats(db, user.id),
      reviewSeen(db, user.id, current.plan),
      db
        .select({ lessonId: lessonProgress.lessonId })
        .from(lessonProgress)
        .where(and(eq(lessonProgress.userId, user.id), eq(lessonProgress.status, "done"))),
    ])
  const unlocked = unlockedFrom(beaten, backbone)
  const doneLessons = new Set(doneRows.map((r) => r.lessonId))
  const planned = new Map(current.plan.modules.map((m) => [m.moduleId, m]))
  const due = dueConcepts(mastery, backbone, unlocked, Number.MAX_SAFE_INTEGER, seen)
  const streak = computeStreak(days, now.toISOString().slice(0, 10))
  const open = new Set(unlocked)
  const conceptTitle = new Map(backbone.modules.flatMap((m) => m.concepts.map((c) => [c.id, c.title] as const)))
  const firstConcept = position?.lesson.concepts.map((id) => conceptTitle.get(id)).find(Boolean)
  const learnModule = position?.moduleId ?? backbone.modules[backbone.modules.length - 1].id

  return (
    <DashboardView
      d={{
        now,
        track: backbone.track,
        planVersion: current.version,
        headline: firstConcept ?? "Rust",
        streak,
        level: levelFor(xpTotal),
        xpTotal,
        stats,
        activity: act,
        next: position
          ? { minutes: position.lesson.minutes, title: position.lesson.title, exercise: position.lesson.exercise }
          : null,
        learnHref: `/rustly/learn/${learnModule}`,
        reviewCount: due.length,
        // Scope: every unlocked module's required concepts (the design mixes modules).
        mastery: backbone.modules
          .filter((m) => open.has(m.id))
          .flatMap((m) =>
            m.concepts.map((c) => {
              const cm = masteryOf(mastery, c.id)
              return { id: c.id, title: c.title, mastery: cm.mastery, state: cm.state }
            }),
          ),
        strip: {
          modules: backbone.modules.map((m) => ({ id: m.id, number: m.number, label: stripLabel(m), title: m.title })),
          states: stripStates(
            backbone.modules.map((m) => m.id),
            unlocked,
            beaten,
            position?.moduleId ?? null,
          ),
        },
        modules: backbone.modules.map((m) => {
          const pm = planned.get(m.id)
          const lessons = pm?.detail === "lessons" ? pm.lessons : []
          return {
            id: m.id,
            number: m.number,
            title: m.title,
            boss: `Boss: ${m.boss.title}`,
            done: lessons.filter((l) => doneLessons.has(l.id)).length,
            total: lessons.length,
            locked: !open.has(m.id),
          }
        }),
        currentModuleId: position?.moduleId,
        badges: earned,
        recent,
        budget,
      }}
    />
  )
}
