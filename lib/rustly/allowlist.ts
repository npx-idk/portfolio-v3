/**
 * Is this email on the invite list? The list is comma-separated and compared
 * trimmed and lower-cased. A missing email, or an empty or unset list,
 * refuses everyone.
 */
export function isAllowed(
  email: string | null | undefined,
  list: string | undefined = process.env.RUSTLY_ALLOWED_EMAILS
): boolean {
  const wanted = email?.trim().toLowerCase()
  if (!wanted || !list) return false
  return list
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .some((entry) => entry !== "" && entry === wanted)
}
