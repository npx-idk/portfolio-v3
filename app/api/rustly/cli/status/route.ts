import { cliAuth, cliJson } from "@/lib/rustly/cli-http"
import { exerciseDir, getExercise, recentExercises } from "@/lib/rustly/exercises"
import { currentPosition } from "@/lib/rustly/plan"

export const runtime = "nodejs"

/** The token user's current lesson and newest exercise. */
export async function GET(req: Request): Promise<Response> {
  const auth = await cliAuth(req)
  if (auth instanceof Response) return auth
  const { db, userId } = auth
  const [position, [newest]] = await Promise.all([currentPosition(db, userId), recentExercises(db, userId, 1)])
  const row = newest ? await getExercise(db, userId, newest.id) : null
  return cliJson({
    lesson: position ? { moduleId: position.moduleId, lessonId: position.lesson.id, title: position.lesson.title } : null,
    exercise: row ? { id: row.id, number: row.number, title: row.title, dir: exerciseDir(row.number, row.slug) } : null,
  })
}
