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
  cached ??= getDb().then(createAuth)
  return cached
}

export type RustlyUser = { id: string; email: string; name: string }

/** The signed-in user, or null. Route handlers return 401 on null. */
export async function getUser(): Promise<RustlyUser | null> {
  const auth = await getAuth()
  const result = await auth.api.getSession({ headers: await headers() })
  if (!result) return null
  const { id, email, name } = result.user
  return { id, email, name }
}

/** The signed-in user; pages that call this redirect to /rustly/signin when signed out. */
export async function requireUser(): Promise<RustlyUser> {
  const current = await getUser()
  if (!current) redirect("/rustly/signin")
  return current
}
