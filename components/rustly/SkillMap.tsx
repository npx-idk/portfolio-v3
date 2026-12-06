import ConceptNode, { type NodeState } from "./ConceptNode"

export type MapRegion = {
  id: string
  number: number
  title: string
  boss: string
  /** Integer percent. */
  mastery: number
  locked: boolean
  concepts: { id: string; title: string; mastery: number; state: Exclude<NodeState, "locked"> }[]
  /** Plan lessons beyond the backbone: remedial or stretch. */
  side: { id: string; title: string; kind: "remedial" | "stretch" }[]
}

/** One region per module, in order; plain HTML so it reads at 390px. */
export default function SkillMap({ regions }: { regions: MapRegion[] }) {
  return (
    <div className="flex flex-col gap-4">
      {regions.map((r) => (
        <section key={r.id} className={`r-region${r.locked ? " r-region-locked" : ""}`} aria-labelledby={`region-${r.id}`}>
          <header className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h2 id={`region-${r.id}`} className="font-semibold">
              Module {r.number} · {r.title}
            </h2>
            <span className="r-mono r-muted text-sm">{r.locked ? "Locked" : `${r.mastery}%`}</span>
          </header>
          <p className="r-muted r-mono text-xs">Boss: {r.boss}</p>
          {r.locked && <p className="r-muted text-sm">Beat the Module {r.number - 1} boss to unlock</p>}
          <ul className="r-nodes">
            {r.concepts.map((c) => (
              <ConceptNode key={c.id} title={c.title} mastery={c.mastery} state={r.locked ? "locked" : c.state} />
            ))}
          </ul>
          {r.side.length > 0 && (
            <ul className="r-nodes r-nodes-side">
              {r.side.map((s) => (
                <li key={s.id} className="r-node r-node-side" aria-label={`${s.title}, ${s.kind} lesson`}>
                  <span>{s.title}</span>
                  <span className="r-mono r-node-pct" aria-hidden="true">
                    {s.kind}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  )
}
