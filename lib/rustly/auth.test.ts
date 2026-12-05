import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createTestDb, type Db } from "./db/client"
import { account, session, user } from "./db/schema"
import {
  allowListHook,
  createAuth,
  getAuth,
  getUserFromHeaders,
  type Auth,
} from "./auth"

const BASE = "http://localhost:3000"
const oauth = { method: "oauth", oauth: { providerId: "github" } } as const

beforeEach(() => {
  vi.stubEnv(
    "BETTER_AUTH_SECRET",
    "test-secret-test-secret-test-secret-0123456789"
  )
  vi.stubEnv("BETTER_AUTH_URL", BASE)
  vi.stubEnv("GITHUB_CLIENT_ID", "gh-client")
  vi.stubEnv("GITHUB_CLIENT_SECRET", "gh-secret")
  vi.stubEnv("RUSTLY_ALLOWED_EMAILS", "me@x.com")
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

async function count(
  db: Db,
  table: typeof user | typeof account | typeof session
) {
  return (await db.select().from(table)).length
}

describe("allowListHook", () => {
  it("refuses a stranger with invite-only and writes no user row", async () => {
    const db = await createTestDb()
    await expect(
      allowListHook({ email: "stranger@x.com" })
    ).rejects.toMatchObject({
      statusCode: 403,
      body: { code: "invite-only" },
    })
    expect(await count(db, user)).toBe(0)
  })

  it("lets an invited email through", async () => {
    await expect(allowListHook({ email: "Me@X.com" })).resolves.toBeUndefined()
  })
})

describe("createAuth", () => {
  it("never writes a user row for a stranger", async () => {
    const db = await createTestDb()
    const ctx = await createAuth(db).$context
    await expect(
      ctx.internalAdapter.createUser(
        {
          email: "stranger@x.com",
          name: "Stranger",
          emailVerified: true,
        },
        oauth
      )
    ).rejects.toMatchObject({ body: { code: "invite-only" } })
    expect(await count(db, user)).toBe(0)
  })

  it("writes user, account and session rows for an invited email", async () => {
    const db = await createTestDb()
    const ctx = await createAuth(db).$context
    const created = await ctx.internalAdapter.createUser(
      {
        email: "me@x.com",
        name: "Me",
        emailVerified: true,
      },
      oauth
    )
    await ctx.internalAdapter.createAccount({
      userId: created.id,
      providerId: "github",
      accountId: "42",
      accessToken: "token",
      scope: "read:user,user:email",
    })
    const s = await ctx.internalAdapter.createSession(created.id)
    const found = await ctx.internalAdapter.findSession(s.token)
    expect(found?.user.email).toBe("me@x.com")
    expect(await count(db, user)).toBe(1)
    expect(await count(db, account)).toBe(1)
    expect(await count(db, session)).toBe(1)
  })

  it("sends a stranger's GitHub sign-in to /rustly/signin?error=invite-only", async () => {
    const db = await createTestDb()
    const auth = createAuth(db)
    const callback = await githubSignIn(auth, "stranger@x.com", 7)
    expect(callback.status).toBe(302)
    expect(callback.headers.get("location")).toBe(
      "/rustly/signin?error=invite-only"
    )
    expect(await count(db, user)).toBe(0)
    expect(await count(db, account)).toBe(0)
  })

  it("takes access away when an email is removed from the list", async () => {
    const db = await createTestDb()
    const auth = createAuth(db)

    const first = await githubSignIn(auth, "me@x.com", 42)
    expect(first.status).toBe(302)
    expect(first.headers.get("location")).toBe("/rustly")
    const sessionCookie = new Headers({ cookie: cookiesOf(first) })
    expect(await getUserFromHeaders(auth, sessionCookie)).toMatchObject({
      email: "me@x.com",
    })

    vi.stubEnv("RUSTLY_ALLOWED_EMAILS", "someone-else@x.com")

    // (a) the live session no longer counts
    expect(await getUserFromHeaders(auth, sessionCookie)).toBeNull()

    // (b) signing in again as the existing user is refused at the callback
    const again = await githubSignIn(auth, "me@x.com", 42)
    expect(again.status).toBe(302)
    expect(again.headers.get("location")).toBe(
      "/rustly/signin?error=invite-only"
    )
    expect(await count(db, user)).toBe(1)
    expect(await count(db, session)).toBe(1)
  })
})

function cookiesOf(response: Response) {
  return response.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ")
}

/** Runs Better Auth's GitHub OAuth flow with GitHub's endpoints stubbed. */
async function githubSignIn(auth: Auth, email: string, githubId: number) {
  const start = await auth.handler(
    new Request(`${BASE}/api/auth/sign-in/social`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: BASE },
      body: JSON.stringify({ provider: "github", callbackURL: "/rustly" }),
    })
  )
  expect(start.status).toBe(200)
  const { url } = (await start.json()) as { url: string }
  const authorize = new URL(url)
  expect(authorize.searchParams.get("scope")).toContain("user:email")
  const state = authorize.searchParams.get("state")!

  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const href =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.href
            : input.url
      const json = (body: unknown) =>
        new Response(JSON.stringify(body), {
          headers: { "content-type": "application/json" },
        })
      if (href.startsWith("https://github.com/login/oauth/access_token"))
        return json({
          access_token: "gh-token",
          token_type: "bearer",
          scope: "read:user,user:email",
        })
      if (href === "https://api.github.com/user")
        return json({
          id: githubId,
          login: "octo",
          name: "Octo",
          email: null,
          avatar_url: "",
        })
      if (href === "https://api.github.com/user/emails")
        return json([{ email, primary: true, verified: true }])
      throw new Error(`unexpected fetch ${href}`)
    })
  )

  try {
    return await auth.handler(
      new Request(
        `${BASE}/api/auth/callback/github?code=abc&state=${encodeURIComponent(state)}`,
        { headers: { cookie: cookiesOf(start) } }
      )
    )
  } finally {
    vi.unstubAllGlobals()
  }
}

describe("getAuth", () => {
  it("doesn't keep a failed database open: the next call retries", async () => {
    const shared = globalThis as typeof globalThis & { __rustlyDb?: Promise<Db> }
    const before = shared.__rustlyDb
    try {
      vi.stubEnv("VERCEL", "1")
      vi.stubEnv("DATABASE_URL", "")
      shared.__rustlyDb = undefined
      await expect(getAuth()).rejects.toThrow(/DATABASE_URL is not set/)

      shared.__rustlyDb = createTestDb()
      await expect(getAuth()).resolves.toHaveProperty("api")
    } finally {
      shared.__rustlyDb = before
    }
  })
})
