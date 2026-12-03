import { isLetterId } from "@/lib/letters/rules"
import { readMedia } from "@/lib/letters/store"

export const runtime = "nodejs"

/**
 * Serves a letter's photos and voice note. Supports byte ranges, which Safari needs
 * before it will play or seek audio.
 */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string; name: string }> }
) {
  const { id, name } = await params
  const file = isLetterId(id) ? await readMedia(id, name) : null
  if (!file) return new Response("Not found", { status: 404 })
  const size = file.body.length
  const headers: Record<string, string> = {
    "Content-Type": file.type,
    "Cache-Control": "private, max-age=3600",
    "Accept-Ranges": "bytes",
  }
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") ?? "")
  if (range && (range[1] || range[2])) {
    let start = range[1] ? Number(range[1]) : size - Number(range[2])
    let end = range[1] && range[2] ? Number(range[2]) : size - 1
    start = Math.max(0, start)
    end = Math.min(size - 1, end)
    if (start > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } })
    return new Response(new Uint8Array(file.body.subarray(start, end + 1)), {
      status: 206,
      headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(end - start + 1) },
    })
  }
  return new Response(new Uint8Array(file.body), { headers: { ...headers, "Content-Length": String(size) } })
}
