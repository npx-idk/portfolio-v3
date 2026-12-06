import { RetryError } from "ai"

const GENERIC = "An error occurred."
const MAX_DETAIL = 300

function short(text: string): string {
  const t = text.replace(/\s+/g, " ").trim()
  return t.length > MAX_DETAIL ? `${t.slice(0, MAX_DETAIL)}…` : t
}

/**
 * The text the chat shows when a model call fails. Provider refusals (billing,
 * quota, bad key) are explained with the provider's own message, so the owner
 * can act on them; anything else stays generic so internal details never reach
 * the browser.
 */
export function describeModelError(error: unknown): string {
  const e = RetryError.isInstance(error) ? error.lastError : error
  // APICallError (direct providers) and the AI Gateway's own errors both carry
  // the HTTP status code.
  if (!(e instanceof Error) || !("statusCode" in e) || typeof e.statusCode !== "number") return GENERIC
  const detail = short(e.message)
  if (e.statusCode === 401) return `The AI provider rejected the API key: ${detail}`
  if (e.statusCode === 402 || e.statusCode === 403) return `The AI provider refused the request: ${detail}`
  if (e.statusCode === 429) return `The AI provider's usage limit was reached: ${detail}`
  return GENERIC
}
