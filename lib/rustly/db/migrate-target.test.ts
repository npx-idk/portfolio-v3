import { describe, expect, it } from "vitest"
import { migrationTarget } from "./migrate-target"

describe("migrationTarget", () => {
  it("migrates a production Vercel build, preferring the unpooled URL", () => {
    expect(
      migrationTarget({ VERCEL_ENV: "production", DATABASE_URL: "postgres://pooled", DATABASE_URL_UNPOOLED: "postgres://direct" }),
    ).toEqual({ kind: "migrate", url: "postgres://direct" })
  })

  it("falls back to DATABASE_URL when there is no unpooled URL", () => {
    expect(migrationTarget({ VERCEL_ENV: "production", DATABASE_URL: "postgres://pooled" })).toEqual({
      kind: "migrate",
      url: "postgres://pooled",
    })
  })

  it("skips preview builds, so an unmerged branch never changes the production database", () => {
    expect(migrationTarget({ VERCEL_ENV: "preview", DATABASE_URL: "postgres://x" })).toMatchObject({ kind: "skip" })
  })

  it("skips local builds (local dev migrates PGlite itself)", () => {
    expect(migrationTarget({ DATABASE_URL: "postgres://x" })).toMatchObject({ kind: "skip" })
  })

  it("skips when RUSTLY_SKIP_MIGRATE=1", () => {
    expect(
      migrationTarget({ VERCEL_ENV: "production", DATABASE_URL: "postgres://x", RUSTLY_SKIP_MIGRATE: "1" }),
    ).toMatchObject({ kind: "skip" })
  })

  it("fails a production build that has no database URL", () => {
    expect(migrationTarget({ VERCEL_ENV: "production" })).toMatchObject({ kind: "error" })
  })
})
