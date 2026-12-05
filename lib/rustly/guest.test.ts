import { describe, expect, it } from "vitest"
import { lookupForGuest, normalizeErrorCode } from "./guest"

describe("normalizeErrorCode", () => {
  it.each([
    ["e382", "E0382"],
    ["0382", "E0382"],
    [" E0382 ", "E0382"],
    ["E0382", "E0382"],
  ])("%j -> %j", (input, out) => expect(normalizeErrorCode(input)).toBe(out))

  it.each([["<script>"], [""], ["1".repeat(500)], [undefined], ["E12345"]])("%j -> null", (input) =>
    expect(normalizeErrorCode(input)).toBeNull(),
  )
})

describe("lookupForGuest", () => {
  it("explains a known code", () => {
    const r = lookupForGuest("E0382")
    expect(r && "explanation" in r && r.explanation).toContain("moved")
  })
  it("reports a miss with the code", () => {
    expect(lookupForGuest("E9999")).toEqual({ code: "E9999", missing: true })
  })
  it("reports junk as a miss without a code", () => {
    expect(lookupForGuest("<script>")).toEqual({ code: null, missing: true })
  })
  it("returns null with no input", () => {
    expect(lookupForGuest(undefined)).toBeNull()
    expect(lookupForGuest("")).toBeNull()
  })
})
