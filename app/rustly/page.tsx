import Link from "next/link"
import { redirect } from "next/navigation"
import { and, eq } from "drizzle-orm"
import Mascot from "@/components/mascot/Mascot"
import GuestCourse from "@/components/rustly/guest/GuestCourse"
import type { RustlyUser } from "@/lib/rustly/auth"
import { getViewer } from "@/lib/rustly/viewer"
import { loadBackbone } from "@/lib/rustly/backbone"
import { getDb } from "@/lib/rustly/db/client"
import { lessonProgress } from "@/lib/rustly/db/schema"
import { currentPosition, getCurrentPlan } from "@/lib/rustly/plan"
import ModuleList from "@/components/rustly/ModuleList"
import RecentExercises from "@/components/rustly/RecentExercises"
import StreakChip from "@/components/rustly/StreakChip"
import XpBar from "@/components/rustly/XpBar"
import { badges as loadBadges } from "@/lib/rustly/badges"
import { conceptMastery, moduleMastery, unlockedModules } from "@/lib/rustly/mastery"
import { recentExercises } from "@/lib/rustly/exercises"
import { computeStreak } from "@/lib/rustly/streak"
import { levelFor, passDays, totalXp } from "@/lib/rustly/xp"
import { overCap } from "@/lib/rustly/spend"

const usd = (n: number) => `$${n.toFixed(2)}`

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
  const [current, position, budget, xpTotal, days, recent, earned, mastery, unlocked] = await Promise.all([
    getCurrentPlan(db, user.id),
    currentPosition(db, user.id),
    overCap(db, user.id),
    totalXp(db, user.id),
    passDays(db, user.id),
    recentExercises(db, user.id, 5),
    loadBadges(db, user.id),
    conceptMastery(db, user.id),
    unlockedModules(db, user.id, backbone),
  ])
  const open = new Set(unlocked)
  const byModule = moduleMastery(mastery, backbone)
  const streak = computeStreak(days, new Date().toISOString().slice(0, 10))
  const level = levelFor(xpTotal)

  if (!current) {
    return (
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-8 px-6 py-16">
        <Mascot state="idle" size={96} />
        <div className="flex flex-col gap-3">
          <h1 className="r-display text-5xl">Let&apos;s plan your course</h1>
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
        <Link href="/rustly/settings" className="r-label hover:underline">
          Settings
        </Link>
      </main>
    )
  }

  const doneRows = await db
    .select({ lessonId: lessonProgress.lessonId })
    .from(lessonProgress)
    .where(and(eq(lessonProgress.userId, user.id), eq(lessonProgress.status, "done")))
  const done = new Set(doneRows.map((r) => r.lessonId))
  const planned = new Map(current.plan.modules.map((m) => [m.moduleId, m]))
  const moduleTitle = (id: string) => backbone.modules.find((m) => m.id === id)
  const positionModule = position ? moduleTitle(position.moduleId) : undefined
  const spentShare = budget.cap > 0 ? Math.min(1, budget.spent / budget.cap) : 1
  const rows = backbone.modules.map((m) => {
    const pm = planned.get(m.id)
    const lessons = pm?.detail === "lessons" ? pm.lessons : []
    return {
      id: m.id,
      number: m.number,
      title: m.title,
      boss: `Boss: ${m.boss.title}`,
      done: lessons.filter((l) => done.has(l.id)).length,
      total: lessons.length,
      mastery: open.has(m.id) ? (byModule.get(m.id) ?? 0) : undefined,
      locked: !open.has(m.id),
    }
  })
  const lastModule = backbone.modules[backbone.modules.length - 1]

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-12 px-6 py-12">
      <section className="flex items-start gap-6">
        <div className="flex flex-1 flex-col gap-4">
          <span className="r-label">Up next</span>
          {position && positionModule ? (
            <>
              <h1 className="r-display text-4xl sm:text-5xl">Continue: {position.lesson.title}</h1>
              <p className="r-muted r-mono text-sm">
                Module {positionModule.number} · {positionModule.title} · {position.lesson.minutes} min
              </p>
              <p className="max-w-xl">{position.lesson.goal}</p>
              <div>
                <Link href={`/rustly/learn/${position.moduleId}`} className="r-btn">
                  Continue lesson
                </Link>
              </div>
            </>
          ) : (
            <>
              <h1 className="r-display text-4xl sm:text-5xl">Every planned lesson is done</h1>
              <p className="r-muted max-w-xl">
                Nice work. Ask the tutor to plan what comes next.
              </p>
              <div>
                <Link href={`/rustly/learn/${lastModule.id}`} className="r-btn">
                  Talk to the tutor
                </Link>
              </div>
            </>
          )}
        </div>
        <Mascot state={position ? "idle" : "proud"} size={72} className="hidden sm:block" />
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <StreakChip current={streak.current} freezes={streak.freezes} />
        </div>
        <XpBar total={xpTotal} level={level} />
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between">
          <h2 className="r-label">Course · {backbone.track}</h2>
          <span className="flex gap-4">
            <Link href="/rustly/map" className="r-label hover:underline">
              Skill map
            </Link>
            <Link href="/rustly/plan" className="r-label hover:underline">
              Plan v{current.version} · Plan history
            </Link>
            <Link href="/rustly/settings" className="r-label hover:underline">
              Settings
            </Link>
          </span>
        </div>
        <ModuleList modules={rows} currentId={position?.moduleId} />
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="r-label">Badges</h2>
        <ul className="flex flex-wrap gap-2">
          {earned.map((b) => (
            <li
              key={b.id}
              className={`r-mono r-badge ${b.earnedAt ? "r-badge-earned" : "r-badge-unearned"}`}
              aria-label={`${b.name}, ${b.earnedAt ? "earned" : "not earned yet"}`}
            >
              {b.name}
            </li>
          ))}
        </ul>
      </section>

      <RecentExercises items={recent} />

      <section className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between">
          <h2 className="r-label">Tutor budget today</h2>
          <span className={`r-mono text-sm ${budget.over ? "r-error-text" : ""}`}>
            {usd(budget.spent)} / {usd(budget.cap)}
          </span>
        </div>
        <div className="r-meter" aria-hidden="true">
          <span style={{ width: `${spentShare * 100}%` }} />
        </div>
        <p className="r-muted text-sm">
          {budget.over
            ? "Today's budget is used up. It resets at midnight UTC — your progress is saved."
            : "Resets at midnight UTC."}
        </p>
      </section>
    </main>
  )
}
