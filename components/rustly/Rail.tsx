"use client"

import Link from "next/link"
import { useOptimistic, useState, useTransition } from "react"
import Mascot, { type MascotState } from "@/components/mascot/Mascot"
import { TEST_SEGMENTS, testSegments, type ExerciseInProgress } from "@/lib/rustly/exercise-progress"
import type { NodeState } from "./ConceptNode"

export type RailData = {
  lesson: { title: string; minutes: number; moduleId: string; moduleLabel: string } | null
  spent: number
  cap: number
  over: boolean
  notes: { id: string; text: string }[]
  xp: { total: number; level: number; name: string; floor: number; next: number | null }
  /** An unlocked concept is due for review. */
  reviewDue?: boolean
  /** The open module: "MODULE N / total", its title and its required concepts with the map's states. */
  module: {
    number: number
    total: number
    title: string
    concepts: { id: string; title: string; state: NodeState; current: boolean }[]
  }
  /** The newest exercise made in this module's thread; null hides the card. */
  exercise: ExerciseInProgress | null
  /** Current streak in days. */
  streak: number
  /** Sessions this ISO week against the weekly goal. */
  week: { done: number; goal: number }
}

export type NoteResult = { ok: true } | { ok: false; error: string }
export type AddNote = (text: string) => Promise<({ ok: true; id: string }) | { ok: false; error: string }>
export type UpdateNote = (id: string, text: string) => Promise<NoteResult>

export const NOTE_MAX = 280
/** The live count shows once a note is longer than this. */
const NOTE_COUNT_FROM = 240

const usd = (n: number) => `$${n.toFixed(2)}`

/** "251 / 280", only once the text is over 240 characters. */
export function NoteCount({ text }: { text: string }) {
  if (text.length <= NOTE_COUNT_FROM) return null
  return (
    <span className={`r-mono text-xs ${text.length > NOTE_MAX ? "r-error-text" : "r-muted"}`} aria-live="polite">
      {text.length} / {NOTE_MAX}
    </span>
  )
}

/** One note: its text with Edit and Delete, or, while editing, an input with Save and Cancel. */
export function NoteRow({
  note,
  editing,
  draft,
  error,
  saving,
  onEdit,
  onDraft,
  onSave,
  onCancel,
  onDelete,
}: {
  note: { id: string; text: string }
  editing: boolean
  draft: string
  error: string | null
  saving: boolean
  onEdit: () => void
  onDraft: (text: string) => void
  onSave: () => void
  onCancel: () => void
  onDelete: () => void
}) {
  if (editing) {
    return (
      <li className="flex flex-col gap-2 border-b border-[var(--r-rule)] py-2 text-sm">
        <input
          className="r-input"
          aria-label="Edit note"
          value={draft}
          maxLength={NOTE_MAX}
          disabled={saving}
          autoFocus
          onChange={(e) => onDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault()
              onSave()
            } else if (e.key === "Escape") {
              onCancel()
            }
          }}
        />
        <div className="flex items-center gap-3">
          <button type="button" className="r-label cursor-pointer hover:underline" disabled={saving} onClick={onSave}>
            Save
          </button>
          <button type="button" className="r-label cursor-pointer hover:underline" disabled={saving} onClick={onCancel}>
            Cancel
          </button>
          <span className="flex-1" />
          <NoteCount text={draft} />
        </div>
        {error && (
          <p role="alert" className="r-error-text text-sm">{error}</p>
        )}
      </li>
    )
  }
  return (
    <li className="flex items-start gap-3 border-b border-[var(--r-rule)] py-2 text-sm">
      <span className="min-w-0 flex-1 break-words">{note.text}</span>
      <button
        type="button"
        className="r-label cursor-pointer hover:underline"
        aria-label={`Edit note: ${note.text}`}
        onClick={onEdit}
      >
        Edit
      </button>
      <button
        type="button"
        className="r-label cursor-pointer hover:underline"
        aria-label={`Delete note: ${note.text}`}
        onClick={onDelete}
      >
        Delete
      </button>
    </li>
  )
}

type NoteChange =
  | { kind: "delete"; id: string }
  | { kind: "update"; id: string; text: string }
  | { kind: "add"; id: string; text: string }

function applyNoteChange(list: { id: string; text: string }[], change: NoteChange) {
  if (change.kind === "delete") return list.filter((n) => n.id !== change.id)
  if (change.kind === "update") return list.map((n) => (n.id === change.id ? { ...n, text: change.text } : n))
  return list.some((n) => n.text === change.text) ? list : [...list, { id: change.id, text: change.text }]
}

/** The rail's notes: add, edit and delete, each saved by a server action. */
function Notes({
  notes: initial,
  addNote,
  updateNote,
  deleteNote,
}: {
  notes: { id: string; text: string }[]
  addNote: AddNote
  updateNote: UpdateNote
  deleteNote: (id: string) => Promise<void>
}) {
  const [notes, change] = useOptimistic(initial, applyNoteChange)
  const [pending, startTransition] = useTransition()
  const [deleteFailed, setDeleteFailed] = useState(false)
  const [newText, setNewText] = useState("")
  const [addError, setAddError] = useState<string | null>(null)
  const [editing, setEditing] = useState<{ id: string; draft: string; error: string | null } | null>(null)

  function remove(id: string) {
    setDeleteFailed(false)
    if (editing?.id === id) setEditing(null)
    startTransition(async () => {
      change({ kind: "delete", id })
      try {
        await deleteNote(id)
      } catch {
        setDeleteFailed(true)
      }
    })
  }

  function add() {
    const text = newText.trim()
    if (!text) return
    if (text.length > NOTE_MAX) {
      setAddError(`Note is longer than ${NOTE_MAX} characters.`)
      return
    }
    setAddError(null)
    startTransition(async () => {
      change({ kind: "add", id: `pending-${text}`, text })
      setNewText("")
      try {
        const res = await addNote(text)
        if (!res.ok) {
          setNewText(text)
          setAddError(res.error)
        }
      } catch {
        setNewText(text)
        setAddError("Couldn't save that note. Try again.")
      }
    })
  }

  function save() {
    if (!editing) return
    const { id, draft } = editing
    const text = draft.trim()
    if (!text) return setEditing({ ...editing, error: "Note is empty." })
    if (text.length > NOTE_MAX) return setEditing({ ...editing, error: `Note is longer than ${NOTE_MAX} characters.` })
    startTransition(async () => {
      change({ kind: "update", id, text })
      setEditing(null)
      try {
        const res = await updateNote(id, text)
        if (!res.ok) setEditing({ id, draft, error: res.error })
      } catch {
        setEditing({ id, draft, error: "Couldn't save that note. Try again." })
      }
    })
  }

  return (
    <section className="flex flex-col gap-2">
      <h2 className="r-label">Notes the tutor keeps</h2>
      {notes.length === 0 ? (
        <p className="r-muted text-sm">
          None yet. The tutor saves short notes on what trips you up, and you can add, edit or delete any.
        </p>
      ) : (
        <ul className="flex flex-col border-t border-[var(--r-rule)]">
          {notes.map((n) => (
            <NoteRow
              key={n.id}
              note={n}
              editing={editing?.id === n.id}
              draft={editing?.id === n.id ? editing.draft : n.text}
              error={editing?.id === n.id ? editing.error : null}
              saving={pending && editing?.id === n.id}
              onEdit={() => setEditing({ id: n.id, draft: n.text, error: null })}
              onDraft={(draft) => setEditing({ id: n.id, draft, error: null })}
              onSave={save}
              onCancel={() => setEditing(null)}
              onDelete={() => remove(n.id)}
            />
          ))}
        </ul>
      )}
      <div className="flex flex-col gap-1">
        <input
          className="r-input"
          aria-label="Add a note"
          placeholder="Add a note"
          value={newText}
          maxLength={NOTE_MAX}
          onChange={(e) => {
            setNewText(e.target.value)
            setAddError(null)
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault()
              add()
            }
          }}
        />
        <div className="flex justify-end">
          <NoteCount text={newText} />
        </div>
        {addError && (
          <p role="alert" className="r-error-text text-sm">{addError}</p>
        )}
      </div>
      {deleteFailed && (
        <p role="alert" className="r-error-text text-sm">
          Couldn&apos;t delete that note. Reload the page and try again.
        </p>
      )}
    </section>
  )
}

type RailProps = {
  mascot: MascotState
  data: RailData
  deleteNote: (id: string) => Promise<void>
  addNote: AddNote
  updateNote: UpdateNote
  /** The module whose thread is open. */
  moduleId: string
  /** Asks the tutor to teach the current lesson (only offered on its own module's page). */
  onStartLesson: () => void
  /** Asks the tutor for a review set (offered when something is due). */
  onStartReview?: () => void
  startDisabled?: boolean
  /** The big mascot at the top (off in the phone disclosure). */
  showMascot?: boolean
}

/** "Exercise in progress": folder, signature, a 5-segment test bar and the last paste. */
function ExerciseProgress({ exercise }: { exercise: ExerciseInProgress }) {
  const tests = exercise.attempt?.tests ?? null
  const on = tests ? testSegments(tests.passed, tests.total) : 0
  let status = "no paste yet"
  if (exercise.attempt) {
    const what = tests
      ? `${tests.passed}/${tests.total} tests`
      : exercise.attempt.status === "compile_error"
        ? "didn't compile"
        : "no tests ran"
    status = `last paste · ${what} · ${exercise.attempt.ago}`
  }
  return (
    <section className="r-rail-exercise" aria-label="Exercise in progress">
      <h2 className="r-kicker">Exercise in progress</h2>
      <p className="r-rail-exercise-name" title={exercise.title}>
        {exercise.dir}
      </p>
      {exercise.signature && <p className="r-rail-exercise-sig">{exercise.signature}</p>}
      <div
        className="r-segs"
        role="meter"
        aria-label="Tests passed in the last paste"
        aria-valuemin={0}
        aria-valuemax={tests?.total ?? 0}
        aria-valuenow={tests?.passed ?? 0}
      >
        {Array.from({ length: TEST_SEGMENTS }, (_, i) =>
          i < on ? <span key={i} className="r-seg" data-on="true" /> : <span key={i} className="r-seg" />,
        )}
      </div>
      <p className="r-rail-exercise-sig">{status}</p>
    </section>
  )
}

/** "LVL 3 · WHISPERER   640 / 900 xp" over the boxed track. */
function RailXp({ xp }: { xp: RailData["xp"] }) {
  const { total, floor, next } = xp
  const max = next ?? Math.max(total, floor)
  const share = next === null ? 1 : Math.min(1, Math.max(0, (total - floor) / (next - floor)))
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3">
        <span className="r-kicker r-kicker-ink">
          Lvl {xp.level} · {xp.name}
        </span>
        <span className="r-rail-meta">{next === null ? `${total} xp · max level` : `${total} / ${next} xp`}</span>
      </div>
      <div
        className="r-xp-track"
        role="meter"
        aria-label={`${xp.name} XP`}
        aria-valuenow={total}
        aria-valuemin={floor}
        aria-valuemax={max}
      >
        <span style={{ width: `${Math.round(share * 100)}%` }} />
      </div>
    </section>
  )
}

/**
 * The chat rail (pen.dev "Tutor — Chat"): the big mascot, the module and its
 * concepts, the exercise in progress, level and chips, Next up (start the
 * current lesson) and today's spend; then review and the notes.
 */
export default function Rail({
  mascot,
  data,
  deleteNote,
  addNote,
  updateNote,
  moduleId,
  onStartLesson,
  onStartReview,
  startDisabled = false,
  showMascot = true,
}: RailProps) {
  const { module: mod } = data
  return (
    <aside className="r-rail" aria-label="Lesson details">
      {showMascot && (
        <div className="r-rail-mascot">
          <Mascot state={mascot} size={120} />
        </div>
      )}

      <section className="flex flex-col gap-1.5">
        <p className="r-kicker">
          Module {mod.number} / {mod.total}
        </p>
        {showMascot && <h2 className="r-display r-rail-title">{mod.title}</h2>}
        <ul className="r-rail-concepts" aria-label="Concepts">
          {mod.concepts.map((c) => (
            <li key={c.id} data-current={c.current ? "true" : undefined} aria-label={`${c.title}, ${c.state}${c.current ? ", current lesson" : ""}`}>
              <span className={`r-dot r-dot-${c.state}`} aria-hidden="true" />
              <span aria-hidden="true">{c.title}</span>
            </li>
          ))}
        </ul>
      </section>

      {data.exercise && <ExerciseProgress exercise={data.exercise} />}

      <RailXp xp={data.xp} />

      <div className="flex flex-wrap gap-1.5">
        <span className="r-chip">
          <b>{data.streak}</b> day streak
        </span>
        <span className="r-chip">
          <b>
            {data.week.done}/{data.week.goal}
          </b>{" "}
          this week
        </span>
      </div>

      <section className="r-rail-next flex flex-col gap-2" aria-label="Next up">
        <p className="r-kicker">
          Next up{data.lesson ? ` · ~${data.lesson.minutes} min` : ""}
        </p>
        {data.lesson ? (
          <>
            {data.lesson.moduleId === moduleId ? (
              <span className="text-sm font-medium">{data.lesson.title}</span>
            ) : (
              <Link href={`/rustly/learn/${data.lesson.moduleId}`} className="r-link text-sm font-medium">
                {data.lesson.title}
              </Link>
            )}
            <span className="r-rail-meta">{data.lesson.moduleLabel}</span>
            {data.lesson.moduleId === moduleId && (
              <button type="button" className="r-rail-start" disabled={startDisabled} onClick={onStartLesson}>
                Start this lesson <span aria-hidden="true">→</span>
              </button>
            )}
          </>
        ) : (
          <span className="r-muted text-sm">No plan yet — the tutor drafts one with you.</span>
        )}
      </section>

      <div className="r-rail-spend">
        <span>today&apos;s spend</span>
        <span className={data.over ? "r-error-text" : undefined}>
          {usd(data.spent)} / {usd(data.cap)}
        </span>
      </div>

      {data.reviewDue && onStartReview && (
        <section className="r-rail-more flex flex-col gap-1.5">
          <h2 className="r-kicker">Review</h2>
          <span className="r-muted text-sm">Some concepts are fading. A short quiz brings them back.</span>
          <div className="pt-2">
            <button
              type="button"
              className="r-quick-btn"
              disabled={startDisabled}
              onClick={onStartReview}
            >
              Start a review
            </button>
          </div>
        </section>
      )}

      <div className="r-rail-more">
        <Notes notes={data.notes} addNote={addNote} updateNote={updateNote} deleteNote={deleteNote} />
      </div>
    </aside>
  )
}

/** An action that first closes the disclosure (so the chat gets the room back); a missing action stays missing. */
export function closeFirst(close: () => void, action: () => void): () => void
export function closeFirst(close: () => void, action: (() => void) | undefined): (() => void) | undefined
export function closeFirst(close: () => void, action: (() => void) | undefined): (() => void) | undefined {
  if (!action) return undefined
  return () => {
    close()
    action()
  }
}

/**
 * Below lg the rail's column is hidden: the same content (without the big
 * mascot) in a disclosure, collapsed by default so the chat keeps the room.
 * "Start this lesson" and "Start a review" close it again.
 */
export function PhoneRail(props: Omit<RailProps, "showMascot">) {
  const [open, setOpen] = useState(false)
  const close = () => setOpen(false)
  return (
    <details
      open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
      className="r-phone-rail border-y border-[var(--r-rule)]"
    >
      <summary className="r-label py-2">Lesson, review and notes</summary>
      <div className="max-h-[60vh] overflow-y-auto pb-4">
        <Rail
          {...props}
          showMascot={false}
          onStartLesson={closeFirst(close, props.onStartLesson)}
          onStartReview={closeFirst(close, props.onStartReview)}
        />
      </div>
    </details>
  )
}
