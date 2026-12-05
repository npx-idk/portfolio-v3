import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createTestDb, type Db } from "./db/client"
import { account, session, user } from "./db/schema"
import { allowListHook, createAuth } from "./auth"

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
    const cookie = start.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ")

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
            id: 7,
            login: "stranger",
            name: "Stranger",
            email: null,
            avatar_url: "",
          })
        if (href === "https://api.github.com/user/emails")
          return json([
            { email: "stranger@x.com", primary: true, verified: true },
          ])
        throw new Error(`unexpected fetch ${href}`)
      })
    )

    const callback = await auth.handler(
      new Request(
        `${BASE}/api/auth/callback/github?code=abc&state=${encodeURIComponent(state)}`,
        {
          headers: { cookie },
        }
      )
    )
    expect(callback.status).toBe(302)
    expect(callback.headers.get("location")).toBe(
      "/rustly/signin?error=invite-only"
    )
    expect(await count(db, user)).toBe(0)
    expect(await count(db, account)).toBe(0)
  })
})
