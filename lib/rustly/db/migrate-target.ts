export type MigrationTarget =
  | { kind: "migrate"; url: string }
  | { kind: "skip"; reason: string }
  | { kind: "error"; reason: string }

/**
 * Whether this build should migrate the Rustly database, and against which URL.
 * Only production Vercel builds migrate: preview builds of unmerged branches
 * must not change the production database, and local dev migrates PGlite on
 * startup. Migrations go over the unpooled connection (PgBouncer is not meant
 * for DDL).
 */
export function migrationTarget(env: Record<string, string | undefined>): MigrationTarget {
  if (env.RUSTLY_SKIP_MIGRATE === "1") return { kind: "skip", reason: "RUSTLY_SKIP_MIGRATE=1" }
  if (env.VERCEL_ENV !== "production") {
    return { kind: "skip", reason: `not a production Vercel build (VERCEL_ENV=${env.VERCEL_ENV ?? "unset"})` }
  }
  const url = env.DATABASE_URL_UNPOOLED || env.DATABASE_URL
  if (!url) return { kind: "error", reason: "production build has no DATABASE_URL_UNPOOLED or DATABASE_URL" }
  return { kind: "migrate", url }
}
