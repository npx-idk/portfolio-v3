import { formatMinutes } from "./format"

type Level = { level: number; name: string; floor: number; next: number | null }

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-xs">
      <dt className="r-mono r-muted">{label}</dt>
      <dd className="r-mono font-semibold">{value}</dd>
    </div>
  )
}

/** The level and XP bar, then exercises passed, time spent and first-try passes. */
export default function StatsCard({
  total,
  level,
  exercisesPassed,
  timeSpentMinutes,
  firstTryPasses,
}: {
  total: number
  level: Level
  exercisesPassed: number
  timeSpentMinutes: number
  firstTryPasses: number
}) {
  const { floor, next } = level
  const share = next === null ? 1 : Math.min(1, Math.max(0, (total - floor) / (next - floor)))
  return (
    <section className="r-panel flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-3">
          <span className="r-kicker r-kicker-ink">
            LVL {level.level} · {level.name}
          </span>
          <span className="r-mono r-muted shrink-0 text-[11px]">
            {next === null ? `${total} xp · max level` : `${total} / ${next} xp`}
          </span>
        </div>
        <div
          className="r-xp-track"
          role="meter"
          aria-label={`${level.name} XP`}
          aria-valuenow={total}
          aria-valuemin={floor}
          aria-valuemax={next ?? Math.max(total, floor)}
        >
          <span style={{ width: `${Math.round(share * 100)}%` }} />
        </div>
      </div>
      <dl className="flex flex-col gap-4">
        <Stat label="exercises passed" value={exercisesPassed} />
        <Stat label="time spent" value={formatMinutes(timeSpentMinutes)} />
        <Stat label="first-try passes" value={firstTryPasses} />
      </dl>
    </section>
  )
}
