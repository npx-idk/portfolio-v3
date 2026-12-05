import { describe, expect, it } from "vitest"
import { loadBackbone } from "./backbone"
import { lookupErrorCode, searchCorpus } from "./corpus"

describe("lookupErrorCode", () => {
  it("finds a code with or without the E", () => {
    expect(lookupErrorCode("0382")?.explanation).toContain("moved")
    expect(lookupErrorCode("E0382")?.code).toBe("E0382")
  })
  it("returns null for unknown codes", () => {
    expect(lookupErrorCode("E9999")).toBeNull()
  })
})

describe("searchCorpus", () => {
  it("finds ownership material in the book", () => {
    const hits = searchCorpus("borrow moved value")
    const book = hits.filter((h) => h.source === "book")
    expect(book.length).toBeGreaterThanOrEqual(1)
    expect(book[0].ref.startsWith("ch04")).toBe(true)
  })
  it("respects the limit and returns nothing for empty queries", () => {
    expect(searchCorpus("ownership", 2).length).toBeLessThanOrEqual(2)
    expect(searchCorpus("   ")).toEqual([])
  })
  it("includes backbone concept titles", () => {
    const concept = loadBackbone().modules[0].concepts[0]
    const hits = searchCorpus(concept.title, 50)
    expect(hits.some((h) => h.source === "backbone" && h.title === concept.title)).toBe(true)
  })
})
