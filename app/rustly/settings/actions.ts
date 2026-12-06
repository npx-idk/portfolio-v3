"use server"

import { revalidatePath } from "next/cache"
import { setWeeklyGoal } from "@/lib/rustly/activity"
import { getUser } from "@/lib/rustly/auth"
import { createToken, revokeToken, TOKEN_NAME_MAX } from "@/lib/rustly/cli-token"
import { getDb } from "@/lib/rustly/db/client"
import { actionError } from "@/lib/rustly/user-error"

/** Creates a CLI token for the signed-in learner. The token is returned once and never again. */
export async function createTokenAction(
  name: string,
): Promise<{ ok: true; id: string; token: string } | { ok: false; error: string }> {
  const user = await getUser()
  if (!user) return { ok: false, error: "Sign in to create a token." }
  if (typeof name !== "string" || name.length > TOKEN_NAME_MAX * 4) {
    return { ok: false, error: `Use a name of 1 to ${TOKEN_NAME_MAX} characters.` }
  }
  try {
    const created = await createToken(await getDb(), user.id, name)
    revalidatePath("/rustly/settings")
    return { ok: true, ...created }
  } catch (e) {
    // Only known messages reach the learner; anything else is logged here.
    return { ok: false, error: actionError(e, "creating a CLI token") }
  }
}

/** Revokes one of the signed-in learner's tokens; another user's id is a no-op. */
export async function revokeTokenAction(id: string): Promise<void> {
  const user = await getUser()
  if (!user) return
  if (typeof id !== "string" || id.length === 0 || id.length > 100) return
  await revokeToken(await getDb(), user.id, id)
  revalidatePath("/rustly/settings")
}

/** Saves the signed-in learner's weekly session goal (1 to 7). */
export async function setWeeklyGoalAction(goal: number): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await getUser()
  if (!user) return { ok: false, error: "Sign in to save a goal." }
  try {
    await setWeeklyGoal(await getDb(), user.id, goal)
    revalidatePath("/rustly/settings")
    revalidatePath("/rustly")
    return { ok: true }
  } catch (e) {
    return { ok: false, error: actionError(e, "saving the weekly goal") }
  }
}
