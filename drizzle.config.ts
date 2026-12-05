import { defineConfig } from "drizzle-kit"

export default defineConfig({
  dialect: "postgresql",
  schema: "./lib/rustly/db/schema.ts",
  out: "./drizzle",
  // Only drizzle-kit migrate (and studio/push) read this. Use Neon's unpooled
  // connection string here; drizzle-kit connects with @neondatabase/serverless.
  dbCredentials: { url: process.env.DATABASE_URL ?? "" },
})
