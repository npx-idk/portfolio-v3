import type { RecentExercise } from "@/lib/rustly/exercises"

/** The last few exercises, each with a download link. */
export default function RecentExercises({ items }: { items: Pick<RecentExercise, "id" | "number" | "title" | "kind" | "verification">[] }) {
  if (items.length === 0) return null
  return (
    <section className="flex flex-col gap-3">
      <h2 className="r-label">Recent exercises</h2>
      <ul className="border-t border-[var(--r-rule)]">
        {items.map((e) => (
          <li key={e.id} className="flex items-baseline gap-4 border-b border-[var(--r-rule)] py-3">
            <span className="r-mono r-muted w-6 shrink-0 text-right text-sm">{String(e.number).padStart(2, "0")}</span>
            <span className="min-w-0 flex-1">{e.title}</span>
            <span className="r-mono r-muted shrink-0 text-sm">{e.verification}</span>
            <a href={`/api/rustly/exercises/${e.id}/download`} className="r-label shrink-0 hover:underline">
              Download
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}
