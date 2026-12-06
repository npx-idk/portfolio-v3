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

describe("docs/rustly-setup.md CLI API", () => {
  const section = doc.split(/^## /m).find((s) => s.startsWith("CLI API"))
  it("has three curl examples using $RUSTLY_TOKEN and no real token", () => {
    expect(section).toBeDefined()
    expect(section!.match(/curl /g)?.length).toBe(3)
    expect(section!.match(/Authorization: Bearer \$RUSTLY_TOKEN/g)?.length).toBe(3)
    expect(doc).not.toMatch(/rly_[A-Za-z0-9_-]{20,}/)
  })
})
