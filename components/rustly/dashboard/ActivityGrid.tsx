import { plural } from "./format"

type Cell = { date: string; level: 0 | 1 | 2 | 3 | 4 }

/** "Last 12 weeks": 12 week columns of 7 days, oldest first, shaded by learner messages that day. */
export default function ActivityGrid({
  grid,
  sessions,
  longestStreak,
}: {
  grid: Cell[]
  sessions: number
  longestStreak: number
}) {
  const active = grid.filter((c) => c.level > 0).length
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="r-kicker">Last 12 weeks</h2>
        <p className="r-mono r-muted text-[11px]">
          {sessions} {plural(sessions, "session")} · longest streak {longestStreak}
        </p>
      </div>
      <div
        className="r-heat"
        role="img"
        aria-label={`Activity over the last 12 weeks: ${active} ${plural(active, "day")} with messages`}
      >
        {grid.map((c) => (
          <span key={c.date} data-date={c.date} data-level={c.level} title={c.date} />
        ))}
      </div>
    </section>
  )
}
