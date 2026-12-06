const SIZE = 120
const STROKE = 8.4 // the design's inner radius is 0.86 of 120
const R = (SIZE - STROKE) / 2
const C = 2 * Math.PI * R

/** Sessions this week against the goal, as a ring that fills clockwise from the top. */
export default function WeeklyGoalRing({ done, goal }: { done: number; goal: number }) {
  const share = goal > 0 ? Math.min(1, Math.max(0, done / goal)) : 0
  const pct = Math.round(share * 100)
  return (
    <section className="r-panel flex flex-col items-center justify-center gap-3.5">
      <div
        className="relative"
        style={{ width: SIZE, height: SIZE }}
        role="meter"
        aria-label={`Weekly goal: ${done} of ${goal} sessions`}
        aria-valuenow={done}
        aria-valuemin={0}
        aria-valuemax={goal}
        data-pct={pct}
      >
        <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true" className="-rotate-90">
          <circle cx={SIZE / 2} cy={SIZE / 2} r={R} fill="none" strokeWidth={STROKE} className="r-ring-track" />
          {pct > 0 && (
            <circle
              cx={SIZE / 2}
              cy={SIZE / 2}
              r={R}
              fill="none"
              strokeWidth={STROKE}
              strokeDasharray={`${(share * C).toFixed(2)} ${C.toFixed(2)}`}
              className="r-ring-fill"
            />
          )}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-0.5" aria-hidden="true">
          <span className="r-display r-ring-value">
            {done}/{goal}
          </span>
          <span className="r-mono r-muted text-[10px] leading-none">sessions</span>
        </div>
      </div>
      <p className="r-kicker">Weekly goal</p>
    </section>
  )
}
