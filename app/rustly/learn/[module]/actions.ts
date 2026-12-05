"use server"

import { revalidatePath } from "next/cache"
import { requireUser } from "@/lib/rustly/auth"
import { getDb } from "@/lib/rustly/db/client"
import { deleteNote } from "@/lib/rustly/store"

/** Deletes one of the signed-in learner's notes; another user's note id is a no-op. */
export async function deleteNoteAction(noteId: string): Promise<void> {
  const user = await requireUser()
  if (typeof noteId !== "string" || noteId.length === 0 || noteId.length > 100) return
  await deleteNote(await getDb(), user.id, noteId)
  revalidatePath("/rustly/learn/[module]", "page")
}
