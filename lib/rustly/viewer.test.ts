import { describe, expect, it } from "vitest"
import { resolveViewer } from "./viewer"

const user = { id: "u1", email: "u@example.com", name: "U" }

describe("resolveViewer", () => {
  it("is the user when signed in, even with a guest cookie", () => {
    expect(resolveViewer(user, "1")).toEqual({ kind: "user", user })
    expect(resolveViewer(user, undefined)).toEqual({ kind: "user", user })
  })
  it("is a guest with the cookie and no user", () => {
    expect(resolveViewer(null, "1")).toEqual({ kind: "guest" })
  })
  it("is null with no cookie or another value", () => {
    expect(resolveViewer(null, undefined)).toBeNull()
    expect(resolveViewer(null, "0")).toBeNull()
  })
})
