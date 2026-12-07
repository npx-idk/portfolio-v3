import { EXERCISE_FILES, type Verification } from "@/lib/rustly/exercises"
import CopyCommandButton from "./CopyCommandButton"
import { Markdown } from "./Markdown"
import { ToolRow } from "./ToolCard"

export type ExerciseCardProps = {
  id: string
  title: string
  kind: string
  dir: string
  verification: Verification
  readme: string
}

/** The README without a leading `# H1` that only repeats the card's title. */
export function readmeBody(readme: string, title: string): string {
  const m = /^\s*#\s+([^\n]*)\n?/.exec(readme)
  if (!m || m[1].trim().toLowerCase() !== title.trim().toLowerCase()) return readme
  return readme.slice(m[0].length).replace(/^\s+/, "")
}

/**
 * A saved exercise: what it is, whether the Playground checked it, the task
 * (README), and two ways to get the cargo project. The solution and hints
 * never reach this card.
 */
export default function ExerciseCard({
  id,
  title,
  kind,
  dir,
  verification,
  readme,
}: ExerciseCardProps) {
  const download = `/api/rustly/exercises/${encodeURIComponent(id)}/download`
  return (
    <div className="flex flex-col gap-3">
      <ToolRow
        name="createExercise"
        tone="plain"
        badge="+"
        title={`created ${EXERCISE_FILES.length} files`}
        meta={`${dir} · zip ready`}
        action={
          <a
            className="r-toolrow-action"
            href={download}
            download
            aria-label={`Download ${dir} as a zip`}
          >
            download
          </a>
        }
      />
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
                <span aria-hidden="true">✓</span> Verified on the Rust
                Playground
              </>
            ) : (
              <>
                <span aria-hidden="true">·</span> Not verified (Playground
                unavailable)
              </>
            )}
          </p>
        </header>
        <Markdown text={readmeBody(readme, title)} />
        <div className="flex flex-wrap gap-2">
          <a className="r-btn" href={download} download>
            Download zip
          </a>
          <CopyCommandButton exerciseId={id} />
        </div>
        <p className="text-sm">
          Run <code>cargo test</code> and paste the output here.
        </p>
      </section>
    </div>
  )
}
