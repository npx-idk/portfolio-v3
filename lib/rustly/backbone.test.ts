import { describe, expect, it } from "vitest"
import { loadBackbone, parseBackbone } from "./backbone"

const ids = [
  "getting-started", "values-types", "control-flow-functions", "ownership-borrowing", "structs-enums",
  "error-handling", "collections", "traits-generics", "lifetimes", "final-project",
]

const mod = (id: string, n: number, prerequisites: string[]) => `
  - id: ${id}
    number: ${n}
    title: ${id}
    prerequisites: [${prerequisites.join(", ")}]
    concepts:
      - { id: ${id}-c, title: C }
    boss: { title: B, brief: b }`

describe("loadBackbone", () => {
  const bb = loadBackbone()
  it("has the track and ten ordered modules", () => {
    expect(bb.track).toBe("Rust Foundations")
    expect(bb.modules.map((m) => m.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    expect(bb.modules.map((m) => m.id)).toEqual(ids)
  })
  it("gives every module 2+ concepts and a boss", () => {
    for (const m of bb.modules) {
      expect(m.concepts.length).toBeGreaterThanOrEqual(2)
      expect(m.boss.title.length).toBeGreaterThan(0)
    }
  })
  it("has unique concept ids", () => {
    const all = bb.modules.flatMap((m) => m.concepts.map((c) => c.id))
    expect(new Set(all).size).toBe(all.length)
  })
  it("covers ownership concepts in module 4", () => {
    const c = bb.modules[3].concepts.map((x) => x.id)
    expect(c).toEqual(expect.arrayContaining(["ownership-move", "borrowing-refs", "slices"]))
  })
  it("sets the rf boss in module 6 or 7", () => {
    expect([bb.modules[5], bb.modules[6]].some((m) => /\brf\b/.test(m.boss.title))).toBe(true)
  })
  it("caches", () => expect(loadBackbone()).toBe(bb))
})

describe("parseBackbone", () => {
  it("rejects an unknown prerequisite", () => {
    expect(() => parseBackbone(`track: T\nmodules:${mod("a", 1, ["nope"])}`)).toThrow("unknown prerequisite")
  })
  it("rejects a later module as prerequisite", () => {
    expect(() => parseBackbone(`track: T\nmodules:${mod("a", 1, ["b"])}${mod("b", 2, [])}`)).toThrow("must come after")
  })
  it("rejects duplicate concept ids", () => {
    const dup = mod("a", 1, []) + mod("b", 2, []).replace("b-c", "a-c")
    expect(() => parseBackbone(`track: T\nmodules:${dup}`)).toThrow("duplicate concept")
  })
})
