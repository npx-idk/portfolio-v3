import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

const doc = readFileSync(join(process.cwd(), "docs", "rustly-setup.md"), "utf8")

describe("docs/rustly-setup.md", () => {
  it("has a before-deploy step that applies the drizzle migrations to Neon, with the exact command", () => {
    const section = doc.split(/^## /m).find((s) => s.startsWith("Before every deploy"))
    expect(section).toBeDefined()
    expect(section).toContain('DATABASE_URL="<Neon unpooled connection string>" npx drizzle-kit migrate')
    expect(section).toMatch(/before (you )?(deploy|redeploy|merge)/i)
  })
})
