import { eq } from "drizzle-orm"
import { betterAuth } from "better-auth"
import { drizzleAdapter } from "better-auth/adapters/drizzle"
import { APIError } from "better-auth/api"
import { headers } from "next/headers"
import { redirect } from "next/navigation"
import { isAllowed } from "./allowlist"
import { getDb, type Db } from "./db/client"
import { account, session, user, verification } from "./db/schema"

/** Error code put on the sign-in URL when an email is not on the list. */
export const INVITE_ONLY = "invite-only"

/**
 * `databaseHooks.user.create.before`: refuses anyone not on
 * RUSTLY_ALLOWED_EMAILS before a user row (and so an account row) is written.
 * The OAuth callback turns the APIError's code into
 * `<errorURL>?error=invite-only`.
 */
export async function allowListHook(candidate: {
  email?: string | null
}): Promise<void> {
  if (!isAllowed(candidate.email)) {
    // No message on purpose: a message becomes an `error_description` param.
    throw new APIError("FORBIDDEN", { code: INVITE_ONLY })
  }
}

/**
 * `databaseHooks.session.create.before`: refuses a new session for a user
 * whose email has since been removed from the list, so re-signing in with
 * GitHub ends at the same `?error=invite-only` URL.
 */
export function sessionAllowListHook(db: Db) {
  return async (candidate: { userId: string }): Promise<void> => {
    const [row] = await db
      .select({ email: user.email })
      .from(user)
      .where(eq(user.id, candidate.userId))
    await allowListHook({ email: row?.email })
  }
}

/** Builds the Better Auth instance. Reads env vars when called, not at import. */
export function createAuth(db: Db) {
  return betterAuth({
    secret: process.env.BETTER_AUTH_SECRET,
    baseURL: process.env.BETTER_AUTH_URL,
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: { user, session, account, verification },
    }),
    socialProviders: {
      github: {
        clientId: process.env.GITHUB_CLIENT_ID ?? "",
        clientSecret: process.env.GITHUB_CLIENT_SECRET ?? "",
        disableDefaultScope: true,
        scope: ["read:user", "user:email"],
      },
    },
    databaseHooks: {
      user: { create: { before: allowListHook } },
      session: { create: { before: sessionAllowListHook(db) } },
    },
    onAPIError: { errorURL: "/rustly/signin" },
  })
}

export type Auth = ReturnType<typeof createAuth>

let cached: Promise<Auth> | undefined

/**
 * The app's auth instance, created on first use so importing this module
 * needs no env vars or database (tests, `next build`).
 */
export function getAuth(): Promise<Auth> {
  if (!cached) {
    const creating = getDb().then(createAuth)
    cached = creating
    // Don't keep a failure: the next request tries again.
    creating.catch(() => {
      if (cached === creating) cached = undefined
    })
  }
  return cached
}

export type RustlyUser = { id: string; email: string; name: string }

/**
 * The user behind the session cookie in `requestHeaders`, or null when there
 * is no valid session or the email is no longer on the allow-list (removal
 * takes effect on the next request, even for live sessions).
 */
export async function getUserFromHeaders(
  auth: Auth,
  requestHeaders: Headers
): Promise<RustlyUser | null> {
  const result = await auth.api.getSession({ headers: requestHeaders })
  if (!result || !isAllowed(result.user.email)) return null
  const { id, email, name } = result.user
  return { id, email, name }
}

/** The signed-in user, or null. Route handlers return 401 on null. */
export async function getUser(): Promise<RustlyUser | null> {
  // headers() first: it marks the render dynamic before auth or the database
  // is touched, so `next build` never opens either while prerendering.
  const requestHeaders = await headers()
  return getUserFromHeaders(await getAuth(), requestHeaders)
}

/** The signed-in user; pages that call this redirect to /rustly/signin when signed out. */
export async function requireUser(): Promise<RustlyUser> {
  const current = await getUser()
  if (!current) redirect("/rustly/signin")
  return current
}
