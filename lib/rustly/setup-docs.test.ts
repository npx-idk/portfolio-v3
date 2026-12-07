import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

const doc = readFileSync(join(process.cwd(), "docs", "rustly-setup.md"), "utf8")

describe("docs/rustly-setup.md", () => {
  it("says production deploys migrate automatically, and how to skip or run it by hand", () => {
    const section = doc.split(/^## /m).find((s) => s.startsWith("Migrations"))
    expect(section).toBeDefined()
    expect(section).toContain("pnpm db:migrate")
    expect(section).toContain("VERCEL_ENV=production")
    expect(section).toContain("RUSTLY_SKIP_MIGRATE=1")
    expect(doc).not.toContain("Before every deploy")
  })

  it("wires the migration into the build script", () => {
    const pkg = JSON.parse(readFileSync(join(process.cwd(), "package.json"), "utf8"))
    expect(pkg.scripts.build).toBe("pnpm db:migrate && next build")
    expect(pkg.scripts["db:migrate"]).toBe("tsx scripts/rustly/migrate.ts")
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
