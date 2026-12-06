export type NodeState = "mastered" | "fading" | "started" | "new" | "locked"

/** One concept on the skill map. How full the accent is carries the meaning. */
export default function ConceptNode({ title, mastery, state }: { title: string; mastery: number; state: NodeState }) {
  return (
    <li className={`r-node r-node-${state}`} aria-label={`${title}, ${mastery}%, ${state}`}>
      <span>{title}</span>
      <span className="r-mono r-node-pct" aria-hidden="true">
        {mastery}%
      </span>
    </li>
  )
}
