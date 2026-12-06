export type NodeState = "mastered" | "fading" | "started" | "new" | "locked"

/**
 * One concept on the skill map: a state dot and the title. The percent shows
 * once there is evidence (not on new or locked concepts).
 */
export default function ConceptNode({
  title,
  mastery,
  state,
  current = false,
}: {
  title: string
  mastery: number
  state: NodeState
  /** The current lesson covers this concept. */
  current?: boolean
}) {
  const label = `${title}, ${mastery}%, ${state}${current ? ", current lesson" : ""}`
  return (
    <li className={`r-map-concept${current ? " r-map-concept-current" : ""}`} aria-label={label}>
      <span className={`r-dot r-dot-${state}`} aria-hidden="true" />
      <span className="r-map-concept-title" aria-hidden="true">{title}</span>
      {state !== "new" && state !== "locked" && (
        <span className="r-map-concept-pct" aria-hidden="true">
          {mastery}%
        </span>
      )}
    </li>
  )
}
