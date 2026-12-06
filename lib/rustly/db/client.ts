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
  try {
    await migrate(db, { migrationsFolder })
  } catch (e) {
    // PGlite's files can be left unreadable if the dev server is killed mid-write.
    if (dataDir && String((e as { cause?: unknown })?.cause ?? e).includes("PGlite failed to initialize")) {
      throw new Error(
        `The local database at ${dataDir} can't be opened (it was probably left half-written when the dev server stopped). ` +
          "Stop the dev server, move that folder aside (e.g. rename it to pglite-broken), and start again: a fresh database is created.",
        { cause: e },
      )
    }
    throw e
  }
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

export const MISSING_DATABASE_URL =
  "DATABASE_URL is not set for this deployment — add the Neon database to this environment"

function openDb(): Promise<Db> {
  if (process.env.DATABASE_URL) {
    return Promise.resolve(
      drizzleNeon(neon(process.env.DATABASE_URL), { schema }) as unknown as Db,
    )
  }
  // Vercel's filesystem is read-only, so the PGlite fallback can't work there
  // (e.g. a Preview environment without the database attached).
  if (process.env.VERCEL) return Promise.reject(new Error(MISSING_DATABASE_URL))
  return openPglite(path.join(process.cwd(), ".rustly", "pglite"))
}

/**
 * DATABASE_URL set → Neon over HTTP; otherwise local PGlite at .rustly/pglite
 * (never on Vercel). A failed open is not cached, so the next call retries.
 */
export function getDb(): Promise<Db> {
  if (!shared.__rustlyDb) {
    const opening = openDb()
    shared.__rustlyDb = opening
    opening.catch(() => {
      if (shared.__rustlyDb === opening) shared.__rustlyDb = undefined
    })
  }
  return shared.__rustlyDb
}
