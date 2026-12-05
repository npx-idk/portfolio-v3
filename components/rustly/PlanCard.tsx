import type { Plan } from "@/lib/rustly/plan"

export type ModuleInfo = { id: string; number: number; title: string }

/**
 * The draftPlan approval card: modules 1–3 with their lessons, the rest as
 * one-line outlines, the tutor's reason, and the two choices.
 */
export default function PlanCard({
  plan,
  reason,
  modules,
  disabled,
  onDecide,
}: {
  plan: Plan
  reason: string
  modules: ModuleInfo[]
  disabled: boolean
  onDecide: (approved: boolean) => void
}) {
  const info = (id: string) => modules.find((m) => m.id === id)
  const detailed = plan.modules.filter((m) => m.detail === "lessons")
  const outlined = plan.modules.filter((m) => m.detail === "outline")
  const totalMinutes = detailed.flatMap((m) => m.lessons).reduce((sum, l) => sum + l.minutes, 0)

  return (
    <section className="r-card flex flex-col gap-5 p-5" aria-label="Proposed plan">
      <div className="flex flex-col gap-1">
        <span className="r-label">Proposed plan</span>
        <h3 className="r-display text-3xl">Your course</h3>
        <p className="r-muted">{reason}</p>
      </div>

      <div className="flex flex-col gap-4">
        {detailed.map((m) => {
          const mod = info(m.moduleId)
          return (
            <div key={m.moduleId} className="flex flex-col gap-1.5">
              <h4 className="font-semibold">
                <span className="r-mono r-muted mr-2 text-sm">{String(mod?.number ?? "").padStart(2, "0")}</span>
                {mod?.title ?? m.moduleId}
              </h4>
              <ol className="flex flex-col border-l border-[var(--r-rule)] pl-4">
                {m.lessons.map((l) => (
                  <li key={l.id} className="flex items-baseline justify-between gap-4 py-0.5">
                    <span>{l.title}</span>
                    <span className="r-mono r-muted shrink-0 text-sm">{l.minutes} min</span>
                  </li>
                ))}
              </ol>
            </div>
          )
        })}
      </div>

      {outlined.length > 0 && (
        <div className="flex flex-col gap-1">
          <span className="r-label">Later, planned as you go</span>
          <ul className="flex flex-col">
            {outlined.map((m) => {
              const mod = info(m.moduleId)
              return (
                <li key={m.moduleId} className="flex gap-2 py-0.5 text-sm">
                  <span className="r-mono r-muted w-6 shrink-0">{String(mod?.number ?? "").padStart(2, "0")}</span>
                  <span className="min-w-0">
                    <span className="font-medium">{mod?.title ?? m.moduleId}</span>
                    {m.outline && <span className="r-muted"> — {m.outline}</span>}
                  </span>
                </li>
              )
            })}
          </ul>
        </div>
      )}

      <hr className="r-rule" />
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="r-btn" disabled={disabled} onClick={() => onDecide(true)}>
          Start with this plan
        </button>
        <button type="button" className="r-btn r-btn-ghost" disabled={disabled} onClick={() => onDecide(false)}>
          Change something
        </button>
        <span className="r-mono r-muted ml-auto text-sm">
          {plan.learner.hoursPerWeek} h/week · first 3 modules ≈ {Math.round(totalMinutes / 60)} h
        </span>
      </div>
    </section>
  )
}
