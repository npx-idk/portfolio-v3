import CourseHeader from "@/components/rustly/CourseHeader"
import RecentExercises from "@/components/rustly/RecentExercises"
import type { Badge } from "@/lib/rustly/badges"
import type { RecentExercise } from "@/lib/rustly/exercises"
import type { Activity } from "@/lib/rustly/activity"
import ActivityGrid from "./ActivityGrid"
import Headline from "./Headline"
import MasteryList, { type MasteryConcept } from "./MasteryList"
import ModuleList, { type ModuleRow } from "./ModuleList"
import NextUpCard from "./NextUpCard"
import SkillStrip, { type StripState } from "./SkillStrip"
import StatsCard from "./StatsCard"
import WeeklyGoalRing from "./WeeklyGoalRing"

const usd = (n: number) => `$${n.toFixed(2)}`

export type DashboardData = {
  now: Date
  track: string
  planVersion: number
  headline: string
  streak: { current: number; best: number; freezes: number }
  level: { level: number; name: string; floor: number; next: number | null }
  xpTotal: number
  stats: { exercisesPassed: number; firstTryPasses: number }
  activity: Pick<Activity, "sessionsTotal" | "thisWeek" | "timeSpentMinutes" | "grid">
  /** The current lesson, or null when every planned lesson is done. */
  next: { minutes: number; title: string; exercise: string } | null
  learnHref: string
  reviewCount: number
  mastery: MasteryConcept[]
  strip: { modules: { id: string; number: number; label: string; title: string }[]; states: StripState[] }
  modules: ModuleRow[]
  currentModuleId?: string
  badges: Pick<Badge, "id" | "name" | "hint" | "earnedAt">[]
  recent: RecentExercise[]
  budget: { spent: number; cap: number; over: boolean }
}

/** The signed-in dashboard with a plan, laid out as the "Dashboard — Home" design. */
export default function DashboardView({ d }: { d: DashboardData }) {
  const spentShare = d.budget.cap > 0 ? Math.min(1, d.budget.spent / d.budget.cap) : 1
  return (
    <main className="mx-auto flex w-full max-w-[1376px] flex-col gap-7 px-5 py-8 sm:px-10 sm:py-9">
      <Headline
        now={d.now}
        sessions={d.activity.sessionsTotal}
        title={d.headline}
        streak={d.streak.current}
        freezes={d.streak.freezes}
        level={d.level}
      />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_260px_320px]">
        {d.next ? (
          <NextUpCard {...d.next} href={d.learnHref} reviewCount={d.reviewCount} />
        ) : (
          <NextUpCard done href={d.learnHref} reviewCount={d.reviewCount} />
        )}
        <div className="grid gap-5 sm:grid-cols-[260px_minmax(0,1fr)] lg:contents">
          <WeeklyGoalRing done={d.activity.thisWeek.done} goal={d.activity.thisWeek.goal} />
          <StatsCard
            total={d.xpTotal}
            level={d.level}
            exercisesPassed={d.stats.exercisesPassed}
            timeSpentMinutes={d.activity.timeSpentMinutes}
            firstTryPasses={d.stats.firstTryPasses}
          />
        </div>
      </div>

      <div className="grid gap-x-5 gap-y-8 lg:grid-cols-[420px_minmax(0,1fr)]">
        <MasteryList concepts={d.mastery} />
        <div className="flex min-w-0 flex-col gap-5">
          <ActivityGrid grid={d.activity.grid} sessions={d.activity.sessionsTotal} longestStreak={d.streak.best} />
          <SkillStrip track={d.track} modules={d.strip.modules} states={d.strip.states} />
        </div>
      </div>

      <hr className="r-rule mt-4" />

      <ModuleList modules={d.modules} currentId={d.currentModuleId} />

      <div className="grid gap-x-10 gap-y-8 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-8">
          <section className="flex flex-col gap-3">
            <h2 className="r-kicker">Badges</h2>
            <ul className="flex flex-wrap gap-2">
              {d.badges.map((b) => (
                <li
                  key={b.id}
                  className={`r-mono r-badge ${b.earnedAt ? "r-badge-earned" : "r-badge-unearned"}`}
                  title={b.hint}
                  aria-label={`${b.name}, ${b.earnedAt ? "earned" : `not earned yet. ${b.hint}`}`}
                >
                  {b.name}
                </li>
              ))}
            </ul>
          </section>
          <section className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between">
              <h2 className="r-kicker">Tutor budget today</h2>
              <span className={`r-mono text-sm ${d.budget.over ? "r-error-text" : ""}`}>
                {usd(d.budget.spent)} / {usd(d.budget.cap)}
              </span>
            </div>
            <div className="r-meter" aria-hidden="true">
              <span style={{ width: `${spentShare * 100}%` }} />
            </div>
            <p className="r-muted text-sm">
              {d.budget.over
                ? "Today's budget is used up. It resets at midnight UTC — your progress is saved."
                : "Resets at midnight UTC."}
            </p>
          </section>
          <CourseHeader track={d.track} version={d.planVersion} />
        </div>
        <RecentExercises items={d.recent} />
      </div>
    </main>
  )
}
