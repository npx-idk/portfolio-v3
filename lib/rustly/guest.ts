import { lookupErrorCode } from "./corpus"

const MAX_INPUT = 10

/** "e382" -> "E0382". Anything that is not one to four digits with an optional E is null. */
export function normalizeErrorCode(input: string | undefined): string | null {
  const trimmed = (input ?? "").trim()
  if (trimmed.length === 0 || trimmed.length > MAX_INPUT) return null
  const m = /^[eE]?(\d{1,4})$/.exec(trimmed)
  return m ? `E${m[1].padStart(4, "0")}` : null
}

export type GuestLookup =
  | { code: string; explanation: string }
  | { code: string | null; missing: true }
  | null

/** Look up an error code for a guest. Null when nothing was asked. */
export function lookupForGuest(input: string | undefined): GuestLookup {
  if (!input || input.trim() === "") return null
  const code = normalizeErrorCode(input)
  if (!code) return { code: null, missing: true }
  return lookupErrorCode(code) ?? { code, missing: true }
}
