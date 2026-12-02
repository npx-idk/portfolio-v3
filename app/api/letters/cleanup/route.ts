import { NextResponse } from "next/server"
import { LIMITS } from "@/lib/letters/rules"
import { blobReady, blobToken } from "@/lib/letters/store"

export const runtime = "nodejs"

/**
 * Daily cron (see vercel.json): deletes letter files in Vercel Blob older than 30 days.
 * Letter records in KV expire on their own; this removes the photos and voice notes.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 })
  }
  const token = blobToken()
  if (!blobReady()) return NextResponse.json({ deleted: 0 })

  const { list, del } = await import("@vercel/blob")
  const cutoff = Date.now() - LIMITS.ttlSeconds * 1000
  let cursor: string | undefined
  let deleted = 0
  do {
    const page = await list({ prefix: "letters/", cursor, limit: 1000, token })
    const old = page.blobs.filter((b) => new Date(b.uploadedAt).getTime() < cutoff).map((b) => b.url)
    if (old.length) {
      await del(old, { token })
      deleted += old.length
    }
    cursor = page.hasMore ? page.cursor : undefined
  } while (cursor)

  return NextResponse.json({ deleted })
}
