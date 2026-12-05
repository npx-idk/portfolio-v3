import { defineConfig } from "drizzle-kit"

export default defineConfig({
  dialect: "postgresql",
  schema: "./lib/rustly/db/schema.ts",
  out: "./drizzle",
})
