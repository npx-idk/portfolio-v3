import { mkdirSync } from "node:fs"
import path from "node:path"
import { neon } from "@neondatabase/serverless"
import { drizzle as drizzleNeon } from "drizzle-orm/neon-http"
import { drizzle as drizzlePglite } from "drizzle-orm/pglite"
import { migrate } from "drizzle-orm/pglite/migrator"
import { PGlite } from "@electric-sql/pglite"
import * as schema from "./schema"

/**
 * Query-builder surface shared by neon-http and pglite. Both extend
 * PgDatabase; note neon-http has no interactive transactions (its
 * `transaction()` throws at runtime), so use `db.batch` or single statements
 * in code that must run on Neon.
 */
export type Db = ReturnType<typeof drizzlePglite<typeof schema>>

const migrationsFolder = path.join(process.cwd(), "drizzle")

async function openPglite(dataDir?: string): Promise<Db> {
  // PGlite creates its own folder but not missing parents (e.g. .rustly/).
  if (dataDir) mkdirSync(path.dirname(dataDir), { recursive: true })
  const db = drizzlePglite(new PGlite(dataDir), { schema })
  await migrate(db, { migrationsFolder })
  return db
}

/** Fresh in-memory PGlite with migrations applied (tests). */
export function createTestDb(): Promise<Db> {
  return openPglite()
}

// Kept on globalThis, not in a module variable: Next bundles route handlers and
// pages separately, and each bundle would otherwise open its own PGlite on the
// same folder (writes from one invisible to the other).
const shared = globalThis as typeof globalThis & { __rustlyDb?: Promise<Db> }

/** DATABASE_URL set → Neon over HTTP; otherwise local PGlite at .rustly/pglite. */
export function getDb(): Promise<Db> {
  shared.__rustlyDb ??= process.env.DATABASE_URL
    ? Promise.resolve(
        drizzleNeon(neon(process.env.DATABASE_URL), { schema }) as unknown as Db,
      )
    : openPglite(path.join(process.cwd(), ".rustly", "pglite"))
  return shared.__rustlyDb
}
