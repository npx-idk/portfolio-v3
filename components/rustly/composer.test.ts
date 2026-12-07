import { describe, expect, it } from "vitest"
import { composerPlaceholder } from "./composer"

describe("composerPlaceholder", () => {
  it("asks for an answer to a pending card first, then says the tutor is replying", () => {
    expect(composerPlaceholder({ pending: true, busy: true, hasPlan: true })).toBe("Answer the card above first")
    expect(composerPlaceholder({ pending: false, busy: true, hasPlan: false })).toBe("The tutor is replying…")
  })
  it("invites a hello with no plan, else the design's text", () => {
    expect(composerPlaceholder({ pending: false, busy: false, hasPlan: false })).toBe("Say hello to start planning")
    expect(composerPlaceholder({ pending: false, busy: false, hasPlan: true })).toBe(
      "ask the tutor, or paste cargo test output…",
    )
  })
})
