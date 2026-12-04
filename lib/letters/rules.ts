export type LetterFont = "hand" | "book" | "type"
export type LetterLining = "dither" | "airmail" | "dots" | "waves" | "checks" | "confetti"
const LININGS: LetterLining[] = ["dither", "airmail", "dots", "waves", "checks", "confetti"]

export interface LetterMeta {
  text: string
  font: LetterFont
  captions: string[]
  /** envelope colour, #RRGGBB uppercase */
  accent: string
  /** letter paper and ink colour, #RRGGBB uppercase */
  letterAccent: string
  from: string
  to: string
  lining: LetterLining
  /** one emoji */
  seal: string
  /** "seal" | "emoji:<emoji>" | "photo:<0-3>" */
  stamp: string
  /** words printed round the seal's rim; may be empty */
  sealText: string
}

export interface StoredLetter extends LetterMeta {
  id: string
  createdAt: string
  expiresAt: string
  /** public URLs */
  photos: string[]
  voice: string | null
}

export const LIMITS = {
  photos: 4,
  voices: 1,
  fileBytes: 5_000_000,
  voiceBytes: 3_000_000,
  text: 5000,
  caption: 120,
  names: 40,
  sealText: 30,
  ttlSeconds: 2_592_000, // 30 days
  perHour: 10,
} as const

const FONTS: LetterFont[] = ["hand", "book", "type"]
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"]
const ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"

/** 22 random base62 characters (~131 bits), so links can't be guessed. */
export function newLetterId(): string {
  const out: string[] = []
  const buf = new Uint8Array(1)
  while (out.length < 22) {
    crypto.getRandomValues(buf)
    // rejection sampling keeps every character equally likely
    if (buf[0] < 248) out.push(ALPHABET[buf[0] % 62])
  }
  return out.join("")
}

/** One emoji (a short grapheme that contains a pictographic character). */
export function isEmoji(v: unknown): v is string {
  return typeof v === "string" && v.length > 0 && v.length <= 16 && /\p{Extended_Pictographic}/u.test(v) && !/[<>&"'\s]/.test(v)
}

export function isLetterId(id: string): boolean {
  return /^[0-9A-Za-z]{22}$/.test(id)
}

export function validateMeta(
  input: unknown
): { ok: true; meta: LetterMeta } | { ok: false; error: string } {
  if (!input || typeof input !== "object") return { ok: false, error: "The letter couldn't be read." }
  const o = input as Record<string, unknown>
  const text = typeof o.text === "string" ? o.text.trim() : ""
  if (!text) return { ok: false, error: "Write something before sealing." }
  if (text.length > LIMITS.text)
    return { ok: false, error: `Letters can be up to ${LIMITS.text} characters.` }
  const font = o.font as LetterFont
  if (!FONTS.includes(font)) return { ok: false, error: "Pick a letter style." }
  const raw = Array.isArray(o.captions) ? o.captions : []
  const captions = raw.slice(0, LIMITS.photos).map((c) => (typeof c === "string" ? c.trim() : ""))
  if (captions.some((c) => c.length > LIMITS.caption))
    return { ok: false, error: `Captions can be up to ${LIMITS.caption} characters.` }
  let accent = "#000ECC"
  if (o.accent !== undefined) {
    if (typeof o.accent !== "string" || !/^#[0-9a-fA-F]{6}$/.test(o.accent))
      return { ok: false, error: "Pick a colour for your letter." }
    accent = o.accent.toUpperCase()
  }
  let letterAccent = accent
  if (o.letterAccent !== undefined) {
    if (typeof o.letterAccent !== "string" || !/^#[0-9a-fA-F]{6}$/.test(o.letterAccent))
      return { ok: false, error: "Pick a colour for your letter." }
    letterAccent = o.letterAccent.toUpperCase()
  }
  const name = (v: unknown) => (typeof v === "string" ? v.trim() : "")
  const from = name(o.from)
  const to = name(o.to)
  if (from.length > LIMITS.names || to.length > LIMITS.names)
    return { ok: false, error: `Names can be up to ${LIMITS.names} characters.` }
  const lining = o.lining === undefined ? "dither" : (o.lining as LetterLining)
  if (!LININGS.includes(lining)) return { ok: false, error: "Pick a lining for your envelope." }
  const seal = o.seal === undefined ? "💌" : o.seal
  if (!isEmoji(seal)) return { ok: false, error: "Pick a seal for your envelope." }
  const stamp = o.stamp === undefined ? "seal" : o.stamp
  const stampOk =
    stamp === "seal" ||
    (typeof stamp === "string" && /^photo:[0-3]$/.test(stamp)) ||
    (typeof stamp === "string" && stamp.startsWith("emoji:") && isEmoji(stamp.slice(6)))
  if (!stampOk) return { ok: false, error: "Pick a stamp for your envelope." }
  const sealText = o.sealText === undefined ? "SEALED HELLO" : o.sealText
  if (typeof sealText !== "string" || sealText.trim().length > LIMITS.sealText)
    return { ok: false, error: `The seal text can be up to ${LIMITS.sealText} characters.` }
  return { ok: true, meta: { text, font, captions, accent, letterAccent, from, to, lining, seal: seal as string, stamp: stamp as string, sealText: sealText.trim() } }
}

type FileInfo = { type: string; size: number }

/** null when fine, otherwise a message for the writer. */
export function validateFiles(photos: FileInfo[], voices: FileInfo[]): string | null {
  if (photos.length > LIMITS.photos) return `You can add up to ${LIMITS.photos} photos.`
  if (voices.length > LIMITS.voices) return "You can add one voice note."
  for (const p of photos) {
    if (!PHOTO_TYPES.includes(p.type)) return "Photos need to be JPEG, PNG or WebP."
    if (p.size > LIMITS.fileBytes) return "Each photo needs to be under 5 MB."
  }
  for (const v of voices) {
    if (!v.type.startsWith("audio/")) return "The voice note needs to be an audio file."
    if (v.size > LIMITS.voiceBytes) return "The voice note needs to be under 3 MB."
  }
  return null
}
