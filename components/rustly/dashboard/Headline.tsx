import { kickerDate, plural } from "./format"

function Chip({ value, label }: { value: string | number; label: string }) {
  return (
    <span className="r-chip">
      <b>{value}</b> {label}
    </span>
  )
}

/** The date and session kicker, "<concept>, today.", and the streak, freeze and level chips. */
export default function Headline({
  now,
  sessions,
  title,
  streak,
  freezes,
  level,
}: {
  now: Date
  sessions: number
  title: string
  streak: number
  freezes: number
  level: { level: number; name: string }
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div className="flex min-w-0 flex-col gap-1.5">
        <p className="r-kicker">
          {kickerDate(now)}
          {sessions > 0 && ` · Session ${sessions}`}
        </p>
        <h1 className="r-display r-headline">{title}, today.</h1>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Chip value={streak} label="day streak" />
        <Chip value={freezes} label={plural(freezes, "freeze")} />
        <Chip value={`LVL ${level.level}`} label={level.name.toLowerCase()} />
      </div>
    </header>
  )
}
