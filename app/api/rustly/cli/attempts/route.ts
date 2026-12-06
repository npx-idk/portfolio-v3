import { parseCargoOutput } from "@/lib/rustly/cargo-output"
import { cliAuth, cliError, cliJson, MAX_BODY_BYTES } from "@/lib/rustly/cli-http"
import { currentPosition } from "@/lib/rustly/plan"
import { saveAttempt } from "@/lib/rustly/store"
import { compactResult } from "@/lib/rustly/tutor/paste"

export const runtime = "nodejs"

/** Saves a cargo run from the CLI as an attempt on the current lesson. Body: { output: string }. */
export async function POST(req: Request): Promise<Response> {
  const auth = await cliAuth(req)
  if (auth instanceof Response) return auth
  const { db, userId } = auth

  // Refuse a declared oversize body before reading it; the byte check below
  // still covers a missing or understated content-length.
  const declared = Number(req.headers.get("content-length"))
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
    return cliError(413, "The output is larger than 200 KB.")
  }
  const text = await req.text()
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) {
    return cliError(413, "The output is larger than 200 KB.")
  }
  let body: unknown
  try {
    body = JSON.parse(text)
  } catch {
    return cliError(400, "The body must be JSON: { \"output\": \"…\" }.")
  }
  const output = (body as { output?: unknown } | null)?.output
  if (!body || typeof body !== "object" || Array.isArray(body) || typeof output !== "string") {
    return cliError(400, "The body needs an \"output\" string.")
  }

  const result = parseCargoOutput(output)
  const position = await currentPosition(db, userId)
  await saveAttempt(db, userId, { lessonId: position?.lesson.id ?? null, result, raw: output, source: "cli" })
  return cliJson({ status: result.status, summary: compactResult(result) })
}
