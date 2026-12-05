import { describe, expect, it } from "vitest"
import { loadBackbone } from "./backbone"
import { bookUrl, lookupForGuest, moduleReadings, normalizeErrorCode, unlink } from "./guest"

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

describe("bookUrl", () => {
  it("drops a -part-N suffix from the anchor", () => {
    expect(bookUrl("ch04-02-references-and-borrowing#mutable-references-part-2")).toBe(
      "https://doc.rust-lang.org/book/ch04-02-references-and-borrowing.html#mutable-references",
    )
  })
  it("links the chapter when there is no anchor", () => {
    expect(bookUrl("ch01-01-installation")).toBe("https://doc.rust-lang.org/book/ch01-01-installation.html")
  })
})

describe("moduleReadings", () => {
  const modules = loadBackbone().modules
  const ownership = modules.find((m) => m.id === "ownership-borrowing")!

  it("keeps link text but drops book-relative link targets, comments and mdBook tags", () => {
    for (const m of modules)
      for (const r of moduleReadings(m)) expect(r.excerpt).not.toMatch(/\]\(|\]\[|^\[[^\]]+\]:|<!--|<\/?Listing|<span|<a id|\{\{#/m)
  })

  it("returns up to five unique book readings for the module", () => {
    const readings = moduleReadings(ownership)
    expect(readings.length).toBeGreaterThanOrEqual(1)
    expect(readings.length).toBeLessThanOrEqual(5)
    expect(readings.some((r) => r.url.includes("ch04"))).toBe(true)
    expect(new Set(readings.map((r) => r.url)).size).toBe(readings.length)
    for (const r of readings) {
      expect(r.excerpt.length).toBeLessThanOrEqual(401)
      expect((r.excerpt.match(/```/g)?.length ?? 0) % 2).toBe(0)
      expect(r.url).toMatch(/^https:\/\/doc\.rust-lang\.org\/book\//)
    }
  })
})

describe("lookupForGuest links", () => {
  it("points relative links at doc.rust-lang.org", () => {
    const r = lookupForGuest("E0320")
    const text = r && "explanation" in r ? r.explanation : ""
    expect(text).toContain("https://doc.rust-lang.org/error_codes/E0072.html")
    expect(text).not.toMatch(/\]\((?!https?:|#)/)
  })
})

describe("unlink", () => {
  it("drops images entirely, without a stray bang", () => {
    expect(unlink("see ![a diagram](img/x.svg) here")).not.toContain("!")
  })
  it("keeps link text", () => {
    expect(unlink("a [link](ch01.html) b")).toBe("a link b")
  })
})
