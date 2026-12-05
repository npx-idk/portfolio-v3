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
  const db = drizzlePglite(new PGlite(dataDir), { schema })
  await migrate(db, { migrationsFolder })
  return db
}

/** Fresh in-memory PGlite with migrations applied (tests). */
export function createTestDb(): Promise<Db> {
  return openPglite()
}

let cached: Promise<Db> | undefined

/** DATABASE_URL set → Neon over HTTP; otherwise local PGlite at .rustly/pglite. */
export function getDb(): Promise<Db> {
  cached ??= process.env.DATABASE_URL
    ? Promise.resolve(
        drizzleNeon(neon(process.env.DATABASE_URL), { schema }) as unknown as Db,
      )
    : openPglite(path.join(process.cwd(), ".rustly", "pglite"))
  return cached
}
