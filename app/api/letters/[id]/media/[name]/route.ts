import { isLetterId } from "@/lib/letters/rules"
import { readLocalMedia } from "@/lib/letters/store"

export const runtime = "nodejs"

/** Development only: serves files saved in `.letters/media`. Production files come from Vercel Blob. */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string; name: string }> }
) {
  const { id, name } = await params
  const file = isLetterId(id) ? await readLocalMedia(id, name) : null
  if (!file) return new Response("Not found", { status: 404 })
  return new Response(new Uint8Array(file.body), {
    headers: { "Content-Type": file.type, "Cache-Control": "private, max-age=3600" },
  })
}
