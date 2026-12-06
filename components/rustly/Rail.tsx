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

/** Right column of a lesson: the big mascot, where you are, today's spend and your notes. */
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
  const share = data.cap > 0 ? Math.min(1, data.spent / data.cap) : 1

  return (
    <aside className="flex flex-col gap-8" aria-label="Lesson details">
      {showMascot && (
        <div className="flex justify-center pt-8 pb-2">
          <Mascot state={mascot} size={128} />
        </div>
      )}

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

      <Notes notes={data.notes} addNote={addNote} updateNote={updateNote} deleteNote={deleteNote} />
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
