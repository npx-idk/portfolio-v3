import Link from "next/link"

export type ModuleRow = {
  id: string
  number: number
  title: string
  boss: string
  done: number
  total: number
  locked?: boolean
}

/** The course: each module with lessons done / total and its boss; unlocked ones link to the tutor. */
export default function ModuleList({ modules, currentId }: { modules: ModuleRow[]; currentId?: string }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="r-kicker">Modules</h2>
      <ol className="border-t border-[var(--r-rule)]">
        {modules.map((m) => {
          const current = currentId === m.id
          const inner = (
            <>
              <span className="r-mono r-muted w-6 shrink-0 text-right text-xs">{String(m.number).padStart(2, "0")}</span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className={`text-sm ${current ? "font-semibold" : ""}`}>{m.title}</span>
                <span className="r-mono r-muted truncate text-[11px]">{m.boss}</span>
              </span>
              <span className="r-mono r-muted shrink-0 text-right text-[11px]">
                {m.total > 0 ? `${m.done} / ${m.total} lessons` : "Planned later"}
                {m.locked && " · Locked"}
              </span>
            </>
          )
          return (
            <li key={m.id} className="border-b border-[var(--r-rule)]">
              {m.locked ? (
                <div className="flex items-baseline gap-4 py-2.5">{inner}</div>
              ) : (
                <Link
                  href={`/rustly/learn/${m.id}`}
                  aria-current={current ? "step" : undefined}
                  className="flex items-baseline gap-4 py-2.5 no-underline hover:bg-[var(--r-tint)]"
                >
                  {inner}
                </Link>
              )}
            </li>
          )
        })}
      </ol>
    </section>
  )
}
