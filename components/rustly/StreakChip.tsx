/** "5-day streak · 1 freeze", or "No streak yet". */
export default function StreakChip({ current, freezes }: { current: number; freezes: number }) {
  const text =
    current <= 0
      ? "No streak yet"
      : `${current}-day streak${freezes > 0 ? ` · ${freezes} ${freezes === 1 ? "freeze" : "freezes"}` : ""}`
  return (
    <span className="r-mono inline-block self-start rounded-full border border-[var(--r-rule)] px-3 py-1 text-sm">{text}</span>
  )
}
