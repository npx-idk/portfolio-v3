/**
 * Applies the drizzle migrations in drizzle/ to the Rustly database.
 * Runs before `next build` (see package.json). It migrates only on production
 * Vercel builds; see lib/rustly/db/migrate-target.ts. If a migration fails the
 * build fails, so the previous deployment stays live.
 *
 * Uses the same bookkeeping table as `drizzle-kit migrate`
 * (drizzle.__drizzle_migrations), so migrations applied by hand are skipped.
 */
import path from "node:path"
import pg from "pg"
import { drizzle } from "drizzle-orm/node-postgres"
import { migrate } from "drizzle-orm/node-postgres/migrator"
import { migrationTarget } from "../../lib/rustly/db/migrate-target"

// Any fixed number: serializes two production builds that overlap.
const LOCK_ID = 7_202_612

async function main() {
  const target = migrationTarget(process.env)
  if (target.kind === "skip") {
    console.log(`[rustly] migrations skipped: ${target.reason}`)
    return
  }
  if (target.kind === "error") throw new Error(`[rustly] ${target.reason}`)

  const client = new pg.Client({ connectionString: target.url })
  await client.connect()
  try {
    await client.query("select pg_advisory_lock($1)", [LOCK_ID])
    await migrate(drizzle(client), { migrationsFolder: path.join(process.cwd(), "drizzle") })
    console.log("[rustly] migrations applied")
  } finally {
    await client.query("select pg_advisory_unlock($1)", [LOCK_ID]).catch(() => {})
    await client.end()
  }
}

main().catch((e) => {
  console.error("[rustly] migration failed:", e)
  process.exit(1)
})
