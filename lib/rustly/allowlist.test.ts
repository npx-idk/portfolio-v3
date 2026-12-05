import { afterEach, describe, expect, it, vi } from "vitest"
import { isAllowed } from "./allowlist"

describe("isAllowed", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it("matches trimmed, lower-cased emails", () => {
    expect(isAllowed("Me@X.com", " me@x.com , b@y.io")).toBe(true)
    expect(isAllowed("b@y.io", " me@x.com , b@y.io")).toBe(true)
  })

  it("refuses emails not on the list", () => {
    expect(isAllowed("c@z.com", "me@x.com")).toBe(false)
  })

  it("refuses a missing email", () => {
    expect(isAllowed(null, "me@x.com")).toBe(false)
    expect(isAllowed(undefined, "me@x.com")).toBe(false)
    expect(isAllowed("", "")).toBe(false)
  })

  it("refuses everyone when the list is empty or unset", () => {
    expect(isAllowed("me@x.com", "")).toBe(false)
    expect(isAllowed("me@x.com", " , ")).toBe(false)
    vi.stubEnv("RUSTLY_ALLOWED_EMAILS", undefined)
    expect(isAllowed("me@x.com")).toBe(false)
  })

  it("reads RUSTLY_ALLOWED_EMAILS by default", () => {
    vi.stubEnv("RUSTLY_ALLOWED_EMAILS", "me@x.com")
    expect(isAllowed("ME@x.com")).toBe(true)
  })
})
