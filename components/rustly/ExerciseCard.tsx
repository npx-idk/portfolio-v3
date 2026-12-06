import type { Verification } from "@/lib/rustly/exercises"
import CopyCommandButton from "./CopyCommandButton"
import { Markdown } from "./Markdown"

export type ExerciseCardProps = {
  id: string
  title: string
  kind: string
  dir: string
  verification: Verification
  readme: string
}

/**
 * A saved exercise: what it is, whether the Playground checked it, the task
 * (README), and two ways to get the cargo project. The solution and hints
 * never reach this card.
 */
export default function ExerciseCard({ id, title, kind, dir, verification, readme }: ExerciseCardProps) {
  return (
    <section
      className="r-card flex flex-col gap-4 p-4 sm:p-5"
      aria-label={`Exercise: ${title}`}
      data-exercise={id}
      data-verification={verification}
    >
      <header className="flex flex-col gap-1">
        <span className="r-label">
          Exercise · {kind} · <span className="r-mono">{dir}</span>
        </span>
        <h3 className="text-lg font-medium">{title}</h3>
        <p className="r-muted text-sm">
          {verification === "verified" ? (
            <>
              <span aria-hidden="true">✓</span> Verified on the Rust Playground
            </>
          ) : (
            <>
              <span aria-hidden="true">·</span> Not verified (Playground unavailable)
            </>
          )}
        </p>
      </header>
      <Markdown text={readme} />
      <div className="flex flex-wrap gap-2">
        <a className="r-btn" href={`/api/rustly/exercises/${encodeURIComponent(id)}/download`} download>
          Download zip
        </a>
        <CopyCommandButton exerciseId={id} />
      </div>
      <p className="text-sm">
        Run <code>cargo test</code> and paste the output here.
      </p>
    </section>
  )
}
