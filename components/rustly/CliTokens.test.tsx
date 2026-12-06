import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import CliTokens, { type CliTokenRow } from "./CliTokens"

const noop = async () => ({ ok: false as const, error: "x" })
const row = (i: number, extra: Partial<CliTokenRow> = {}): CliTokenRow => ({
  id: `t${i}`,
  name: `token ${i}`,
  createdAt: "2026-12-01T10:00:00.000Z",
  lastUsedAt: null,
  revoked: false,
  ...extra,
})
const render = (tokens: CliTokenRow[]) =>
  renderToStaticMarkup(<CliTokens tokens={tokens} max={5} create={noop} revoke={async () => {}} />)

describe("CliTokens", () => {
  it("lists name, created and last used, with Revoke for active tokens only", () => {
    const html = render([row(1, { lastUsedAt: "2026-12-05T10:00:00.000Z" }), row(2, { revoked: true })])
    expect(html).toContain("Create a token")
    expect(html).toContain('maxLength="40"')
    expect(html).toContain("token 1")
    expect(html).toContain("Created Dec 1, 2026 · Last used Dec 5, 2026")
    expect(html).toContain("Never used")
    expect(html.match(/>Revoke</g)).toHaveLength(1)
    expect(html).toContain("Revoked")
    expect(html).toContain("Up to 5 active tokens · 1 in use.")
  })

  it("shows the limit message and disables create at 5 active tokens", () => {
    const html = render([1, 2, 3, 4, 5].map((i) => row(i)))
    expect(html).toContain("You have 5 active tokens, the most allowed. Revoke one to create another.")
    expect(html).toMatch(/<input[^>]*disabled/)
  })
})
