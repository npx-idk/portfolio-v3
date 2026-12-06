import Link from "next/link"
import type { MasteryState } from "@/lib/rustly/mastery"

export type MasteryConcept = { id: string; title: string; mastery: number; state: MasteryState }
type Group = { key: "strong" | "review" | "new"; label: string; items: MasteryConcept[] }

const PER_GROUP = 5

/** Pure: strong (mastered), needs review (fading or started), not started (new). Strongest first; new keeps order. */
export function masteryGroups(concepts: MasteryConcept[]): Group[] {
  const byMastery = (a: MasteryConcept, b: MasteryConcept) => b.mastery - a.mastery
  const groups: Group[] = [
    { key: "strong", label: "strong", items: concepts.filter((c) => c.state === "mastered").sort(byMastery) },
    {
      key: "review",
      label: "needs review",
      items: concepts.filter((c) => c.state === "fading" || c.state === "started").sort(byMastery),
    },
    { key: "new", label: "not started", items: concepts.filter((c) => c.state === "new") },
  ]
  return groups.filter((g) => g.items.length > 0)
}

/** Concepts of the unlocked modules, grouped, each with a bar and a percent. */
export default function MasteryList({ concepts, title = "Mastery" }: { concepts: MasteryConcept[]; title?: string }) {
  const groups = masteryGroups(concepts)
  return (
    <section className="flex min-w-0 flex-col gap-3.5">
      <h2 className="r-kicker">{title}</h2>
      {groups.length === 0 && <p className="r-mono r-muted text-xs">No concepts yet.</p>}
      {groups.map((g) => (
        <div key={g.key} className="flex flex-col gap-1.5">
          <h3 className="r-mono text-[11px] font-semibold">
            {g.label} · {g.items.length}
          </h3>
          <ul className="flex flex-col gap-1.5">
            {g.items.slice(0, PER_GROUP).map((c) => (
              <li key={c.id} data-concept={c.id} className="flex items-center gap-3">
                <span className="r-mono r-muted w-40 shrink-0 truncate text-xs" title={c.title}>
                  {c.title}
                </span>
                <span className="r-mastery-track" aria-hidden="true">
                  {g.key !== "new" && <span data-group={g.key} style={{ width: `${c.mastery}%` }} />}
                </span>
                <span className="r-mono r-muted w-9 shrink-0 text-right text-[11px]">
                  {g.key === "new" ? "—" : `${c.mastery}%`}
                  <span className="sr-only"> mastery</span>
                </span>
              </li>
            ))}
          </ul>
          {g.items.length > PER_GROUP && (
            <Link href="/rustly/map" className="r-mono r-muted text-[11px] hover:underline">
              +{g.items.length - PER_GROUP} more on the skill map
            </Link>
          )}
        </div>
      ))}
    </section>
  )
}
