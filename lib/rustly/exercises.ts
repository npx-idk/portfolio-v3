import { createHmac, randomUUID, timingSafeEqual } from "node:crypto"
import { and, desc, eq, sql } from "drizzle-orm"
import { strToU8, zipSync } from "fflate"
import { z } from "zod"
import type { Db } from "./db/client"
import { exercise } from "./db/schema"

export const EXERCISE_KINDS = ["fix", "implement", "predict", "refactor", "boss"] as const
export type ExerciseKind = (typeof EXERCISE_KINDS)[number]

export const EXERCISE_FILES = ["Cargo.toml", "README.md", "src/lib.rs", "tests/check.rs"] as const

export type Verification = "verified" | "unverified"

export const ExerciseInputSchema = z.object({
  lessonId: z.string().min(1).optional().describe("The current lesson's id from the plan"),
  slug: z
    .string()
    .max(40)
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "kebab-case: lowercase letters, digits and dashes")
    .describe("Folder name, kebab-case, at most 40 characters, e.g. ownership-moves"),
  title: z.string().min(1).max(80),
  kind: z.enum(EXERCISE_KINDS),
  readme: z.string().min(1).describe("README.md: the task in Markdown"),
  starter: z.string().min(1).describe("src/lib.rs: compiles, with todo!() where the learner writes code"),
  tests: z.string().min(1).describe("tests/check.rs: integration tests starting with `use exercise::*;`"),
  hints: z.tuple([z.string().min(1), z.string().min(1), z.string().min(1)]).describe("3 hints, gentle to near-answer"),
  solution: z.string().min(1).describe("A full src/lib.rs that passes the tests. Hidden from the learner."),
})

export type ExerciseInput = z.infer<typeof ExerciseInputSchema>
export type ExerciseRow = typeof exercise.$inferSelect

const CARGO_TOML = '[package]\nname = "exercise"\nversion = "0.1.0"\nedition = "2021"\n\n[dependencies]\n'

export function buildFiles(input: ExerciseInput): Record<string, string> {
  return {
    "Cargo.toml": CARGO_TOML,
    "README.md": input.readme,
    "src/lib.rs": input.starter,
    "tests/check.rs": input.tests,
  }
}

/** "04-ownership-moves" */
export function exerciseDir(number: number, slug: string): string {
  return `${String(number).padStart(2, "0")}-${slug}`
}

/** Saves an exercise numbered after the user's existing ones (one statement, no transaction). */
export async function saveExercise(
  db: Db,
  userId: string,
  input: ExerciseInput,
  verification: Verification,
  { moduleId = null }: { moduleId?: string | null } = {},
): Promise<{ id: string; number: number; dir: string }> {
  const id = randomUUID()
  const [row] = await db
    .insert(exercise)
    .values({
      id,
      userId,
      lessonId: input.lessonId ?? null,
      moduleId,
      slug: input.slug,
      title: input.title,
      kind: input.kind,
      number: sql`(select count(*)::int + 1 from ${exercise} where ${exercise.userId} = ${userId})`,
      files: buildFiles(input),
      solution: input.solution,
      hints: [...input.hints],
      verification,
    })
    .returning({ number: exercise.number })
  return { id, number: row.number, dir: exerciseDir(row.number, input.slug) }
}

export async function getExercise(db: Db, userId: string, id: string): Promise<ExerciseRow | null> {
  const [row] = await db
    .select()
    .from(exercise)
    .where(and(eq(exercise.id, id), eq(exercise.userId, userId)))
  return row ?? null
}

export type RecentExercise = Pick<ExerciseRow, "id" | "number" | "title" | "kind" | "verification">

/** The user's newest exercises (never the solution or files). */
export async function recentExercises(db: Db, userId: string, limit: number): Promise<RecentExercise[]> {
  return db
    .select({
      id: exercise.id,
      number: exercise.number,
      title: exercise.title,
      kind: exercise.kind,
      verification: exercise.verification,
    })
    .from(exercise)
    .where(eq(exercise.userId, userId))
    .orderBy(desc(exercise.number))
    .limit(limit)
}

/** The project files under "<dir>/", zipped. */
export function zipExercise(dir: string, files: Record<string, string>): Uint8Array {
  return zipSync(Object.fromEntries(Object.entries(files).map(([name, text]) => [`${dir}/${name}`, strToU8(text)])))
}

export function shellCommand(dir: string, url: string): string {
  const path = `~/rustly/exercises/${dir}`
  return `mkdir -p ${path} && cd ${path} && curl -fsSL '${url}' -o ex.zip && unzip -oq ex.zip && rm ex.zip`
}

const DOWNLOAD_TTL_MS = 60 * 60 * 1000

/** A key for download links only, derived from BETTER_AUTH_SECRET (never the secret itself). */
function secret(): Buffer {
  const s = process.env.BETTER_AUTH_SECRET
  if (!s) throw new Error("BETTER_AUTH_SECRET is not set: signed exercise downloads are off")
  return createHmac("sha256", s).update("rustly-exercise-download").digest()
}

const mac = (payload: string, key: Buffer) => createHmac("sha256", key).update(payload).digest("base64url")

/** A download token for one exercise and user, valid for an hour. */
export function signDownload(id: string, userId: string, now = Date.now()): string {
  const key = secret()
  const payload = Buffer.from(JSON.stringify({ id, u: userId, exp: now + DOWNLOAD_TTL_MS })).toString("base64url")
  return `${payload}.${mac(payload, key)}`
}

export function verifyDownload(id: string, token: string, now = Date.now()): { userId: string } | null {
  const key = secret()
  const [payload, sig, extra] = token.split(".")
  if (!payload || !sig || extra !== undefined) return null
  const expected = Buffer.from(mac(payload, key))
  const given = Buffer.from(sig)
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { id?: unknown; u?: unknown; exp?: unknown }
    if (data.id !== id || typeof data.u !== "string" || typeof data.exp !== "number" || now > data.exp) return null
    return { userId: data.u }
  } catch {
    return null
  }
}
