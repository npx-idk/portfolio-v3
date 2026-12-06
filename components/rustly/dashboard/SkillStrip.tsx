import Link from "next/link"

export type StripState = "done" | "current" | "open" | "locked"

/**
 * Pure: per module in backbone order. Done: the next module is unlocked (its
 * boss was beaten). Current: the position's module, or the newest unlocked one
 * with no position. Open: unlocked, not beaten, not current. Locked: the rest.
 */
export function stripStates(ids: string[], unlocked: string[], currentId: string | null): StripState[] {
  const open = new Set(unlocked)
  const current = currentId && open.has(currentId) ? currentId : ([...ids].reverse().find((id) => open.has(id)) ?? null)
  return ids.map((id, i) => {
    if (id === current) return "current"
    if (!open.has(id)) return "locked"
    return i + 1 < ids.length && open.has(ids[i + 1]) ? "done" : "open"
  })
}

/** The skill map in one row: a square per module, linking to the full map. */
export default function SkillStrip({
  track,
  modules,
  states,
}: {
  track: string
  modules: { id: string; number: number; label: string; title: string }[]
  states: StripState[]
}) {
  return (
    <section className="r-panel r-panel-tight flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="r-kicker">Skill map · {track}</h2>
        <Link href="/rustly/map" className="r-mono shrink-0 text-[11px] hover:underline">
          open map →
        </Link>
      </div>
      <ol className="r-strip">
        {modules.map((m, i) => {
          const state = states[i]
          const inner = (
            <>
              <span className="r-strip-mark" aria-hidden="true" />
              <span className="r-strip-label">
                {m.number} {m.label}
                {state === "locked" && <span className="sr-only">, locked</span>}
              </span>
            </>
          )
          return (
            <li key={m.id} data-state={state} title={`${m.number}. ${m.title} (${state})`}>
              {state === "locked" ? (
                inner
              ) : (
                <Link href={`/rustly/learn/${m.id}`} aria-current={state === "current" ? "step" : undefined}>
                  {inner}
                </Link>
              )}
            </li>
          )
        })}
      </ol>
    </section>
  )
}
