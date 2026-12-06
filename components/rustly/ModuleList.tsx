import Link from "next/link"

export type ModuleRow = {
  id: string
  number: number
  title: string
  boss: string
  done: number
  total: number
  /** Integer percent over the module's required concepts. */
  mastery?: number
  locked?: boolean
}

/** The course: each module with lessons done / total and its boss. */
export default function ModuleList({ modules, currentId }: { modules: ModuleRow[]; currentId?: string }) {
  return (
    <ol className="border-t border-[var(--r-rule)]">
      {modules.map((m) => (
        <li key={m.id} className="border-b border-[var(--r-rule)]">
          <Link
            href={`/rustly/learn/${m.id}`}
            className="flex items-baseline gap-4 py-3 no-underline hover:bg-[var(--r-tint)]"
            aria-current={currentId === m.id ? "step" : undefined}
          >
            <span className="r-mono r-muted w-6 shrink-0 text-right text-sm">
              {String(m.number).padStart(2, "0")}
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className={currentId === m.id ? "font-semibold" : ""}>{m.title}</span>
              <span className="r-muted r-mono truncate text-xs">{m.boss}</span>
            </span>
            <span className="r-mono r-muted shrink-0 text-sm">
              {m.total > 0 ? `${m.done} / ${m.total} lessons` : "Planned later"}
              {m.locked ? " · Locked" : m.mastery !== undefined && ` · ${Math.round(m.mastery)}%`}
            </span>
          </Link>
        </li>
      ))}
    </ol>
  )
}
