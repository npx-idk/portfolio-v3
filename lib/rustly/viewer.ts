import { cookies } from "next/headers"
import { getUser, type RustlyUser } from "./auth"

export const GUEST_COOKIE = "rustly_guest"

/** Who is looking: a signed-in user, a guest reading the course, or nobody. */
export type Viewer = { kind: "user"; user: RustlyUser } | { kind: "guest" } | null

/** A signed-in user always wins over a leftover guest cookie. */
export function resolveViewer(user: RustlyUser | null, guestCookie: string | undefined): Viewer {
  if (user) return { kind: "user", user }
  if (guestCookie === "1") return { kind: "guest" }
  return null
}

/** The current viewer. Never throws: an unreadable session counts as signed out. */
export async function getViewer(): Promise<Viewer> {
  const user = await getUser().catch(() => null)
  const store = await cookies()
  return resolveViewer(user, store.get(GUEST_COOKIE)?.value)
}
