import { NextResponse } from "next/server"
import { isLetterId } from "@/lib/letters/rules"
import { getLetter } from "@/lib/letters/store"

export const runtime = "nodejs"

const NOT_FOUND = { error: "This letter has expired or the link is wrong." }

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const letter = isLetterId(id) ? await getLetter(id) : null
  if (!letter) {
    return NextResponse.json(NOT_FOUND, { status: 404, headers: { "Cache-Control": "no-store" } })
  }
  return NextResponse.json(letter, { headers: { "Cache-Control": "no-store" } })
}
