import { NextResponse } from "next/server"
import { LIMITS, validateFiles, validateMeta } from "@/lib/letters/rules"
import { NotConfiguredError, hitRateLimit, saveLetter } from "@/lib/letters/store"

export const runtime = "nodejs"

function clientIp(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local"
}

export async function POST(req: Request) {
  if (await hitRateLimit(clientIp(req))) {
    return NextResponse.json(
      { error: "You've sent a lot of letters this hour. Try again later." },
      { status: 429 }
    )
  }

  const form = await req.formData().catch(() => null)
  if (!form) return NextResponse.json({ error: "The letter couldn't be read." }, { status: 400 })

  let raw: unknown = null
  try {
    raw = JSON.parse(String(form.get("meta") ?? ""))
  } catch {
    raw = null
  }
  const checked = validateMeta(raw)
  if (!checked.ok) return NextResponse.json({ error: checked.error }, { status: 400 })

  const photos: File[] = []
  for (let i = 0; i < LIMITS.photos + 1; i++) {
    const f = form.get(`photo${i}`)
    if (f instanceof File && f.size > 0) photos.push(f)
  }
  const voiceEntry = form.get("voice")
  const voice = voiceEntry instanceof File && voiceEntry.size > 0 ? voiceEntry : null
  const extraVoice = form.getAll("voice").length > 1

  const fileError = validateFiles(
    photos,
    voice ? (extraVoice ? [voice, voice] : [voice]) : []
  )
  if (fileError) {
    const tooBig = /under \d MB/.test(fileError)
    return NextResponse.json({ error: fileError }, { status: tooBig ? 413 : 400 })
  }

  try {
    const origin = new URL(req.url).origin
    const letter = await saveLetter(checked.meta, photos, voice, origin)
    return NextResponse.json(
      { id: letter.id, url: `${origin}/sealed-hello?l=${letter.id}` },
      { status: 201 }
    )
  } catch (e) {
    if (e instanceof NotConfiguredError)
      return NextResponse.json({ error: `Letters aren't set up on this site yet (missing ${e.message}).` }, { status: 503 })
    console.error("letter save failed", e)
    return NextResponse.json(
      { error: "Your letter couldn't be saved. Please try again." },
      { status: 500 }
    )
  }
}
