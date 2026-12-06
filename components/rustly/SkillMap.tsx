import { Check, Lock, Swords } from "lucide-react"
import Link from "next/link"
import ConceptNode, { type NodeState } from "./ConceptNode"

/** beaten: its boss is beaten. current: holds the current lesson. open: unlocked, neither. */
export type RegionStatus = "beaten" | "current" | "open" | "locked"

export type MapRegion = {
  id: string
  number: number
  title: string
  boss: string
  /** Integer percent. */
  mastery: number
  status: RegionStatus
  /** Can differ from status === "beaten": the current region may have its boss beaten. */
  bossBeaten: boolean
  concepts: {
    id: string
    title: string
    mastery: number
    state: Exclude<NodeState, "locked">
    /** The current lesson covers it. */
    current?: boolean
  }[]
  /** Plan lessons beyond the backbone: remedial or stretch. */
  side: { id: string; title: string; kind: "remedial" | "stretch" }[]
}

const PER_ROW = 5

/**
 * Pure. The grid cell of region i of n in the snake: rows of five, odd rows
 * left to right, even rows right to left. conn: where the line to region i+1
 * leaves the card (null for the last region).
 */
export function snakeCell(i: number, n: number): { row: number; col: number; conn: "right" | "left" | "down" | null } {
  const row = Math.floor(i / PER_ROW)
  const k = i % PER_ROW
  const forward = row % 2 === 0
  const col = forward ? k + 1 : PER_ROW - k
  const conn = i >= n - 1 ? null : k === PER_ROW - 1 ? "down" : forward ? "right" : "left"
  return { row: row + 1, col, conn }
}

/**
 * Pure: per module in backbone order. The position's module is current; an
 * unlocked module whose boss is beaten is beaten; other unlocked modules are
 * open; the rest are locked. No position: no current region.
 */
export function regionStatuses(
  ids: string[],
  unlocked: string[],
  beaten: Set<string>,
  currentId: string | null,
): { status: RegionStatus; bossBeaten: boolean }[] {
  const open = new Set(unlocked)
  return ids.map((id) => {
    if (!open.has(id)) return { status: "locked", bossBeaten: false }
    const bossBeaten = beaten.has(id)
    return { status: id === currentId ? "current" : bossBeaten ? "beaten" : "open", bossBeaten }
  })
}

const STATUS_LABEL: Record<RegionStatus, string> = {
  beaten: "boss beaten",
  current: "you are here",
  open: "open",
  locked: "locked",
}

const LEGEND: NodeState[] = ["mastered", "fading", "started", "new", "locked"]

const pad2 = (n: number) => String(n).padStart(2, "0")

/**
 * The skill map (pen.dev "Skill Map · neutral"): a header with the legend,
 * then one card per module. From lg up the cards snake across a 5-column grid
 * joined by connector lines; below lg they stack in backbone order.
 */
export default function SkillMap({ track, regions }: { track: string; regions: MapRegion[] }) {
  const cleared = regions.filter((r) => r.bossBeaten).length
  return (
    <div className="r-map flex flex-col gap-8">
      <header className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex flex-col gap-1.5">
          <p className="r-kicker">
            Track · {track} · {cleared} of {regions.length} regions
          </p>
          <h1 className="r-display r-headline">Skill map</h1>
        </div>
        <ul className="r-map-legend" aria-label="Legend">
          {LEGEND.map((s) => (
            <li key={s}>
              <span className={`r-dot r-dot-${s}`} aria-hidden="true"></span>
              {s}
            </li>
          ))}
        </ul>
      </header>

      <ol className="r-map-grid">
        {regions.map((r, i) => {
          const cell = snakeCell(i, regions.length)
          const locked = r.status === "locked"
          const next = regions[i + 1]
          const boss = locked ? "locked" : r.bossBeaten ? "beaten" : "current"
          const BossIcon = boss === "locked" ? Lock : boss === "beaten" ? Check : Swords
          return (
            <li
              key={r.id}
              data-region={r.id}
              data-status={r.status}
              data-row={cell.row}
              data-col={cell.col}
              {...(cell.conn && { "data-conn": cell.conn, "data-conn-on": String(next?.status !== "locked") })}
              className="r-map-card"
              style={{ "--row": cell.row, "--col": cell.col } as React.CSSProperties}
              aria-current={r.status === "current" ? "step" : undefined}
            >
              <div className="r-map-head">
                <span className="r-map-num">
                  {pad2(r.number)}
                  {!locked && <span className="r-map-pct"> · {r.mastery}%</span>}
                </span>
                <span className="r-map-status">{STATUS_LABEL[r.status]}</span>
              </div>
              <h2 className="r-display r-map-title">
                {locked ? (
                  <>
                    {r.title}
                    {r.number > 1 && <span className="sr-only">, beat the Module {r.number - 1} boss to unlock</span>}
                  </>
                ) : (
                  <Link href={`/rustly/learn/${r.id}`} className="r-map-link">
                    {r.title}
                  </Link>
                )}
              </h2>
              <ul className="r-map-concepts">
                {r.concepts.map((c) => (
                  <ConceptNode
                    key={c.id}
                    title={c.title}
                    mastery={c.mastery}
                    state={locked ? "locked" : c.state}
                    current={!locked && c.current}
                  />
                ))}
                {r.side.map((s) => (
                  <li key={s.id} className="r-map-side" aria-label={`${s.title}, ${s.kind} lesson`}>
                    <span className="r-map-side-mark" aria-hidden="true">
                      +
                    </span>
                    <span aria-hidden="true">{s.title}</span>
                    <span className="r-map-concept-pct" aria-hidden="true">
                      {s.kind}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="r-map-boss" data-boss={boss}>
                <BossIcon size={12} strokeWidth={2} />
                <span>boss · {r.boss}</span>
                {boss === "beaten" && <span className="sr-only">, beaten</span>}
              </p>
            </li>
          )
        })}
      </ol>

      {/* The design's footnote, worded to what the app does. */}
      <p className="r-map-note">
        a node fills in at 80% mastery · beating a region’s boss unlocks the next · fading and started nodes come back
        in review sets
      </p>
    </div>
  )
}

