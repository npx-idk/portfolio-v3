"use client"

import Link from "next/link"
import { useOptimistic, useState, useTransition } from "react"
import Mascot, { type MascotState } from "@/components/mascot/Mascot"
import XpBar from "./XpBar"

export type RailData = {
  lesson: { title: string; minutes: number; moduleId: string; moduleLabel: string } | null
  spent: number
  cap: number
  over: boolean
  notes: { id: string; text: string }[]
  xp: { total: number; level: number; name: string; floor: number; next: number | null }
  /** An unlocked concept is due for review. */
  reviewDue?: boolean
}

const usd = (n: number) => `$${n.toFixed(2)}`

/** Right column of a lesson: the big mascot, where you are, today's spend and your notes. */
export default function Rail({
  mascot,
  data,
  deleteNote,
  moduleId,
  onStartLesson,
  onStartReview,
  startDisabled = false,
}: {
  mascot: MascotState
  data: RailData
  deleteNote: (id: string) => Promise<void>
  /** The module whose thread is open. */
  moduleId: string
  /** Asks the tutor to teach the current lesson (only offered on its own module's page). */
  onStartLesson: () => void
  /** Asks the tutor for a review set (offered when something is due). */
  onStartReview?: () => void
  startDisabled?: boolean
}) {
  const [notes, removeNote] = useOptimistic(data.notes, (list, id: string) =>
    list.filter((n) => n.id !== id),
  )
  const [, startTransition] = useTransition()
  const [failed, setFailed] = useState(false)
  const share = data.cap > 0 ? Math.min(1, data.spent / data.cap) : 1

  function remove(id: string) {
    setFailed(false)
    startTransition(async () => {
      removeNote(id)
      try {
        await deleteNote(id)
      } catch {
        setFailed(true)
      }
    })
  }

  return (
    <aside className="flex flex-col gap-8" aria-label="Lesson details">
      <div className="flex justify-center pt-8 pb-2">
        <Mascot state={mascot} size={128} />
      </div>

      <XpBar total={data.xp.total} level={data.xp} />

      <section className="flex flex-col gap-1.5">
        <h2 className="r-label">Current lesson</h2>
        {data.lesson ? (
          <>
            {data.lesson.moduleId === moduleId ? (
              <span className="font-medium">{data.lesson.title}</span>
            ) : (
              <Link href={`/rustly/learn/${data.lesson.moduleId}`} className="r-link font-medium">
                {data.lesson.title}
              </Link>
            )}
            <span className="r-mono r-muted text-sm">
              {data.lesson.moduleLabel} · {data.lesson.minutes} min
            </span>
            {data.lesson.moduleId === moduleId && (
              <div className="pt-2">
                <button
                  type="button"
                  className="r-btn r-btn-ghost px-3 py-1.5"
                  disabled={startDisabled}
                  onClick={onStartLesson}
                >
                  Start this lesson
                </button>
              </div>
            )}
          </>
        ) : (
          <span className="r-muted text-sm">No plan yet — the tutor drafts one with you.</span>
        )}
      </section>

      {data.reviewDue && onStartReview && (
        <section className="flex flex-col gap-1.5">
          <h2 className="r-label">Review</h2>
          <span className="r-muted text-sm">Some concepts are fading. A short quiz brings them back.</span>
          <div className="pt-2">
            <button
              type="button"
              className="r-btn r-btn-ghost px-3 py-1.5"
              disabled={startDisabled}
              onClick={onStartReview}
            >
              Start a review
            </button>
          </div>
        </section>
      )}

      <section className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between">
          <h2 className="r-label">Spend today</h2>
          <span className={`r-mono text-sm ${data.over ? "r-error-text" : ""}`}>
            {usd(data.spent)} / {usd(data.cap)}
          </span>
        </div>
        <div className="r-meter" aria-hidden="true">
          <span style={{ width: `${share * 100}%` }} />
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="r-label">Notes the tutor keeps</h2>
        {notes.length === 0 ? (
          <p className="r-muted text-sm">
            None yet. The tutor saves short notes on what trips you up, and you can delete any.
          </p>
        ) : (
          <ul className="flex flex-col border-t border-[var(--r-rule)]">
            {notes.map((n) => (
              <li key={n.id} className="flex items-start gap-3 border-b border-[var(--r-rule)] py-2 text-sm">
                <span className="flex-1">{n.text}</span>
                <button
                  type="button"
                  className="r-label cursor-pointer hover:underline"
                  aria-label={`Delete note: ${n.text}`}
                  onClick={() => remove(n.id)}
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        )}
        {failed && (
          <p role="alert" className="r-error-text text-sm">
            Couldn&apos;t delete that note. Reload the page and try again.
          </p>
        )}
      </section>
    </aside>
  )
}
