import Link from "next/link"

export type StripState = "done" | "current" | "open" | "locked"

/**
 * Pure: per module in backbone order. Done: its boss is beaten. Current: the
 * position's module (none with no position). Open: unlocked, not beaten, not
 * current. Locked: the rest. Same rules as SkillMap's regionStatuses.
 */
export function stripStates(
  ids: string[],
  unlocked: string[],
  beaten: Set<string>,
  currentId: string | null,
): StripState[] {
  const open = new Set(unlocked)
  return ids.map((id) => {
    if (!open.has(id)) return "locked"
    if (id === currentId) return "current"
    return beaten.has(id) ? "done" : "open"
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
