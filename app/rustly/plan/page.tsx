import type { Metadata } from "next"
import Link from "next/link"
import { redirect } from "next/navigation"
import { PlanChangeList } from "@/components/rustly/PlanChangeCard"
import type { ModuleInfo } from "@/components/rustly/PlanCard"
import { loadBackbone } from "@/lib/rustly/backbone"
import { getDb } from "@/lib/rustly/db/client"
import { listPlanVersions, type Plan } from "@/lib/rustly/plan"
import { diffPlans } from "@/lib/rustly/plan-diff"
import { getViewer } from "@/lib/rustly/viewer"

export const metadata: Metadata = { title: "Plan history · Rustly" }

const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" })

const lessonCount = (plan: Plan) => plan.modules.reduce((n, m) => n + m.lessons.length, 0)

export default async function PlanHistoryPage() {
  const viewer = await getViewer()
  // Signed-in learners only: a guest has no plan.
  if (viewer?.kind !== "user") redirect("/rustly/signin")

  const db = await getDb()
  const backbone = loadBackbone()
  const modules: ModuleInfo[] = backbone.modules.map((m) => ({ id: m.id, number: m.number, title: m.title }))
  const versions = await listPlanVersions(db, viewer.user.id)

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-10 px-6 py-12">
      <div className="flex flex-col gap-3">
        <Link href="/rustly" className="r-label hover:underline">
          ← Course
        </Link>
        <h1 className="r-display text-4xl sm:text-5xl">Plan history</h1>
        <p className="r-muted max-w-xl">
          Every version of your plan, newest first, with what changed and why.
        </p>
      </div>

      {versions.length === 0 ? (
        <p className="r-muted">
          No plan yet. <Link href="/rustly/learn/getting-started">Start planning</Link> with the tutor.
        </p>
      ) : (
        <ol className="flex flex-col border-t border-[var(--r-rule)]">
          {versions.map((v, i) => {
            const previous = versions[i + 1]
            const diff = previous ? diffPlans(previous.plan, v.plan) : []
            return (
              <li key={v.version} className="flex flex-col gap-3 border-b border-[var(--r-rule)] py-6">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <h2 className="font-semibold">
                    Version {v.version}
                    {i === 0 && <span className="r-label ml-3">Current</span>}
                  </h2>
                  <time className="r-mono r-muted text-sm" dateTime={v.createdAt.toISOString()}>
                    {dateFormat.format(v.createdAt)}
                  </time>
                </div>
                {v.reason && <p>{v.reason}</p>}
                {previous ? (
                  diff.length > 0 ? (
                    <PlanChangeList diff={diff} modules={modules} plan={v.plan} />
                  ) : (
                    <p className="r-muted text-sm">No lesson changes from version {previous.version}.</p>
                  )
                ) : (
                  <p className="r-muted text-sm">Your first plan · {lessonCount(v.plan)} lessons planned.</p>
                )}
              </li>
            )
          })}
        </ol>
      )}
    </main>
  )
}
