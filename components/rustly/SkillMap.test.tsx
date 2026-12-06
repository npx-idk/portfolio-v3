import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import ConceptNode from "./ConceptNode"
import SkillMap, { type MapRegion } from "./SkillMap"

describe("ConceptNode", () => {
  it("carries the state class and an aria-label", () => {
    for (const state of ["mastered", "fading", "started", "new", "locked"] as const) {
      const html = renderToStaticMarkup(<ConceptNode title="Ownership and moves" mastery={72} state={state} />)
      expect(html).toContain(`r-node-${state}`)
      expect(html).toContain(`aria-label="Ownership and moves, 72%, ${state}"`)
    }
  })
})

const regions: MapRegion[] = [
  {
    id: "m1",
    number: 1,
    title: "Basics",
    boss: "Guess game",
    mastery: 64,
    locked: false,
    concepts: [
      { id: "c1", title: "Variables", mastery: 90, state: "mastered" },
      { id: "c2", title: "Types", mastery: 40, state: "fading" },
      { id: "c3", title: "Loops", mastery: 10, state: "started" },
      { id: "c4", title: "Match", mastery: 0, state: "new" },
    ],
    side: [{ id: "l1", title: "Extra drill", kind: "remedial" }],
  },
  {
    id: "m2",
    number: 2,
    title: "Ownership",
    boss: "Moves",
    mastery: 0,
    locked: true,
    concepts: [{ id: "c5", title: "Moves", mastery: 0, state: "new" }],
    side: [],
  },
]

describe("SkillMap", () => {
  const html = renderToStaticMarkup(<SkillMap regions={regions} />)
  it("labels each region and shows percent and boss", () => {
    expect(html).toContain("Module 1 · Basics")
    expect(html).toContain("Module 2 · Ownership")
    expect(html).toContain("64%")
    expect(html).toContain("Boss: Guess game")
  })
  it("renders each fill state", () => {
    for (const s of ["mastered", "fading", "started", "new", "locked"]) expect(html).toContain(`r-node-${s}`)
  })
  it("a locked region reads the unlock copy and its nodes are locked", () => {
    expect(html).toContain("Beat the Module 1 boss to unlock")
    expect(html).toContain('aria-label="Moves, 0%, locked"')
    expect(html).not.toContain("Beat the Module 0 boss")
  })
  it("shows plan side nodes with the lesson title", () => {
    expect(html).toContain("Extra drill")
    expect(html).toContain("r-node-side")
    expect(html).toContain("remedial")
  })
  it("has aria labels on concept nodes", () => {
    expect(html).toContain('aria-label="Variables, 90%, mastered"')
    expect(html).toContain('aria-label="Types, 40%, fading"')
  })
})
