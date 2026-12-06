export type XpLevel = { level: number; name: string; floor: number; next: number | null }

/** The level name, the XP total and a meter from this level's floor to the next. */
export default function XpBar({ total, level }: { total: number; level: XpLevel }) {
  const { floor, next } = level
  const max = next ?? Math.max(total, floor)
  const share = next === null ? 1 : Math.min(1, Math.max(0, (total - floor) / (next - floor)))
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <span className="r-label">{level.name}</span>
        <span className="r-mono text-sm">{next === null ? `${total} XP · max level` : `${total} / ${next} XP`}</span>
      </div>
      <div
        className="r-meter"
        role="meter"
        aria-label={`${level.name} XP`}
        aria-valuenow={total}
        aria-valuemin={floor}
        aria-valuemax={max}
      >
        <span style={{ width: `${Math.round(share * 100)}%` }} />
      </div>
    </div>
  )
}
