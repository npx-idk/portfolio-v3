import { cliAuth, cliError, NO_STORE } from "@/lib/rustly/cli-http"
import { exerciseDir, getExercise, zipExercise } from "@/lib/rustly/exercises"

export const runtime = "nodejs"

/** The exercise's project as a zip, for the token's user only. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const auth = await cliAuth(req)
  if (auth instanceof Response) return auth
  const { id } = await params
  const row = await getExercise(auth.db, auth.userId, id)
  // Unknown and someone else's look the same.
  if (!row) return cliError(404, "No such exercise.")
  const dir = exerciseDir(row.number, row.slug)
  return new Response(zipExercise(dir, row.files) as BodyInit, {
    headers: {
      "content-type": "application/zip",
      "content-disposition": `attachment; filename="${dir}.zip"`,
      ...NO_STORE,
    },
  })
}
