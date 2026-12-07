/** The boxed XP track: a meter from this level's floor to the next level. */
export default function XpTrack({
  total,
  level,
}: {
  total: number
  level: { name: string; floor: number; next: number | null }
}) {
  const { floor, next } = level
  const max = next ?? Math.max(total, floor)
  const share = next === null ? 1 : Math.min(1, Math.max(0, (total - floor) / (next - floor)))
  return (
    <div
      className="r-xp-track"
      role="meter"
      aria-label={`${level.name} XP`}
      aria-valuenow={total}
      aria-valuemin={floor}
      aria-valuemax={max}
    >
      <span style={{ width: `${Math.round(share * 100)}%` }} />
    </div>
  )
}
