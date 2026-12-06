import { getUser } from "@/lib/rustly/auth"
import { getDb } from "@/lib/rustly/db/client"
import { exerciseDir, getExercise, shellCommand, signDownload } from "@/lib/rustly/exercises"

export const runtime = "nodejs"

const SAFE_BASE = /^https?:\/\/[A-Za-z0-9.\-:\[\]]+(\/[A-Za-z0-9._~\-\/]*)?$/

const error = (status: number, message: string) => Response.json({ error: message }, { status })

/** A shell command that fetches the exercise with a fresh signed link (valid for an hour). Session only. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const user = await getUser()
  if (!user) return error(401, "Sign in to get this exercise.")
  const { id } = await params
  const row = await getExercise(await getDb(), user.id, id)
  if (!row) return error(404, "No such exercise.")
  let token: string
  try {
    token = signDownload(row.id, user.id)
  } catch {
    return error(503, "Download links are off on this server. Use Download zip instead.")
  }
  const base = (process.env.BETTER_AUTH_URL || new URL(req.url).origin).replace(/\/+$/, "")
  // The URL sits inside single quotes in a shell command: a forged Host or
  // env value with a quote (or anything outside the URL-safe set) is refused.
  if (!SAFE_BASE.test(base)) return error(500, "The server's base URL is not usable for a download link.")
  const url = `${base}/api/rustly/exercises/${encodeURIComponent(row.id)}/download?t=${encodeURIComponent(token)}`
  return Response.json(
    { command: shellCommand(exerciseDir(row.number, row.slug), url) },
    { headers: { "cache-control": "private, no-store" } },
  )
}
