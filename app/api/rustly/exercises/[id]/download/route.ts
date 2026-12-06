import { getUser } from "@/lib/rustly/auth"
import { getDb } from "@/lib/rustly/db/client"
import { exerciseDir, getExercise, verifyDownload, zipExercise } from "@/lib/rustly/exercises"

export const runtime = "nodejs"

const error = (status: number, message: string) => Response.json({ error: message }, { status })

/** Who may download: the signed-in owner, or anyone holding a valid signed link (the shell command's curl). */
async function downloader(id: string, token: string | null): Promise<string | null> {
  const user = await getUser()
  if (user) return user.id
  if (!token) return null
  try {
    return verifyDownload(id, token)?.userId ?? null
  } catch {
    // No BETTER_AUTH_SECRET: signed links are off, only the session works.
    return null
  }
}

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await params
  const userId = await downloader(id, new URL(req.url).searchParams.get("t"))
  if (!userId) return error(401, "Sign in to download this exercise.")
  const row = await getExercise(await getDb(), userId, id)
  // Unknown and someone else's look the same.
  if (!row) return error(404, "No such exercise.")
  const dir = exerciseDir(row.number, row.slug)
  const zip = zipExercise(dir, row.files)
  return new Response(zip as BodyInit, {
    headers: {
      "content-type": "application/zip",
      "content-disposition": `attachment; filename="${dir}.zip"`,
      "cache-control": "private, no-store",
    },
  })
}
