"use server"

import { revalidatePath } from "next/cache"
import { requireUser } from "@/lib/rustly/auth"
import { getDb } from "@/lib/rustly/db/client"
import { addNote, deleteNote, updateNote } from "@/lib/rustly/store"
import { actionError } from "@/lib/rustly/user-error"

/** Deletes one of the signed-in learner's notes; another user's note id is a no-op. */
export async function deleteNoteAction(noteId: string): Promise<void> {
  const user = await requireUser()
  if (typeof noteId !== "string" || noteId.length === 0 || noteId.length > 100) return
  await deleteNote(await getDb(), user.id, noteId)
  revalidatePath("/rustly/learn/[module]", "page")
}

/** Adds a note for the signed-in learner (trimmed, 1-280 characters; a duplicate returns the existing id). */
export async function addNoteAction(
  text: string,
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const user = await requireUser()
  if (typeof text !== "string") return { ok: false, error: "Note is empty." }
  try {
    const id = await addNote(await getDb(), user.id, text)
    revalidatePath("/rustly/learn/[module]", "page")
    return { ok: true, id }
  } catch (e) {
    // Only known messages reach the learner; anything else is logged here.
    return { ok: false, error: actionError(e, "adding a note") }
  }
}

/** Edits one of the signed-in learner's notes; another user's note id is "Note not found." and changes nothing. */
export async function updateNoteAction(
  noteId: string,
  text: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await requireUser()
  if (typeof noteId !== "string" || noteId.length === 0 || noteId.length > 100) {
    return { ok: false, error: "Note not found." }
  }
  if (typeof text !== "string") return { ok: false, error: "Note is empty." }
  try {
    // updateNote's own { ok: false } results are known messages; a thrown error isn't.
    const result = await updateNote(await getDb(), user.id, noteId, text)
    if (result.ok) revalidatePath("/rustly/learn/[module]", "page")
    return result
  } catch (e) {
    return { ok: false, error: actionError(e, "updating a note") }
  }
}
