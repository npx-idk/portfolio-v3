import fs from "fs/promises"
import path from "path"
import { LIMITS, newLetterId, type LetterMeta, type StoredLetter } from "./rules"

/*
 * Letters live in Vercel KV (record) + Vercel Blob (files) in production,
 * and in a local `.letters/` folder in development — the same split as
 * app/api/notes/route.ts. Production is used only when both stores are set up.
 */

const LOCAL_DIR = path.join(process.cwd(), ".letters")
const remote = () => Boolean(process.env.KV_REST_API_URL && process.env.BLOB_READ_WRITE_TOKEN)

export class NotConfiguredError extends Error {}
/** On Vercel without both stores, fail clearly instead of writing to a read-only disk. */
function assertConfigured() {
  if (process.env.VERCEL && !remote()) {
    const missing = [!process.env.KV_REST_API_URL && "KV_REST_API_URL", !process.env.BLOB_READ_WRITE_TOKEN && "BLOB_READ_WRITE_TOKEN"].filter(Boolean).join(", ")
    console.error(`sealed hello letters: storage not configured (missing ${missing})`)
    throw new NotConfiguredError(missing)
  }
}

const EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/mpeg": "mp3",
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/aac": "aac",
  "audio/ogg": "ogg",
  "audio/webm": "webm",
}
const TYPE_BY_EXT: Record<string, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  wav: "audio/wav",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  aac: "audio/aac",
  ogg: "audio/ogg",
  webm: "audio/webm",
}
const extFor = (type: string) => EXT[type.split(";")[0]] ?? (type.startsWith("audio/") ? "audio" : "bin")

async function putFile(id: string, name: string, file: File, origin: string): Promise<string> {
  if (remote()) {
    const { put } = await import("@vercel/blob")
    const res = await put(`letters/${id}/${name}`, file, {
      access: "public",
      contentType: file.type,
      addRandomSuffix: false,
    })
    return res.url
  }
  const dir = path.join(LOCAL_DIR, "media", id)
  await fs.mkdir(dir, { recursive: true })
  await fs.writeFile(path.join(dir, name), Buffer.from(await file.arrayBuffer()))
  return `${origin}/api/letters/${id}/media/${name}`
}

/** Files are written first, then the record, so a failed upload leaves no letter behind. */
export async function saveLetter(
  meta: LetterMeta,
  photos: File[],
  voice: File | null,
  origin: string
): Promise<StoredLetter> {
  assertConfigured()
  const id = newLetterId()
  const photoUrls: string[] = []
  for (let i = 0; i < photos.length; i++) {
    photoUrls.push(await putFile(id, `photo-${i}.${extFor(photos[i].type)}`, photos[i], origin))
  }
  const voiceUrl = voice ? await putFile(id, `voice.${extFor(voice.type)}`, voice, origin) : null
  const now = Date.now()
  const letter: StoredLetter = {
    ...meta,
    id,
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + LIMITS.ttlSeconds * 1000).toISOString(),
    photos: photoUrls,
    voice: voiceUrl,
  }
  if (remote()) {
    const { kv } = await import("@vercel/kv")
    await kv.set(`letter:${id}`, letter, { ex: LIMITS.ttlSeconds })
  } else {
    await fs.mkdir(LOCAL_DIR, { recursive: true })
    await fs.writeFile(path.join(LOCAL_DIR, `${id}.json`), JSON.stringify(letter))
  }
  return letter
}

export async function getLetter(id: string): Promise<StoredLetter | null> {
  let letter: StoredLetter | null = null
  if (remote()) {
    const { kv } = await import("@vercel/kv")
    letter = await kv.get<StoredLetter>(`letter:${id}`)
  } else {
    try {
      letter = JSON.parse(await fs.readFile(path.join(LOCAL_DIR, `${id}.json`), "utf-8"))
    } catch {
      letter = null
    }
  }
  if (!letter || Date.parse(letter.expiresAt) < Date.now()) return null
  return letter
}

const localHits = new Map<string, number>()

/** True when this call goes over the hourly limit for this visitor. */
export async function hitRateLimit(ip: string): Promise<boolean> {
  // local development: everything comes from one address, so a shared hourly cap only gets in the way
  if (process.env.NODE_ENV !== "production" && !remote()) return false
  const hour = Math.floor(Date.now() / 3_600_000)
  const key = `letters:rate:${ip}:${hour}`
  if (remote()) {
    const { kv } = await import("@vercel/kv")
    const n = await kv.incr(key)
    if (n === 1) await kv.expire(key, 3600)
    return n > LIMITS.perHour
  }
  const n = (localHits.get(key) ?? 0) + 1
  localHits.set(key, n)
  return n > LIMITS.perHour
}

/** Development only: read a stored file back. */
export async function readLocalMedia(
  id: string,
  name: string
): Promise<{ body: Buffer; type: string } | null> {
  if (remote() || !/^[\w.-]+$/.test(name)) return null
  try {
    const body = await fs.readFile(path.join(LOCAL_DIR, "media", id, name))
    const type = TYPE_BY_EXT[name.split(".").pop() ?? ""] ?? "application/octet-stream"
    return { body, type }
  } catch {
    return null
  }
}
