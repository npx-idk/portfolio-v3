import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import ConceptNode from "./ConceptNode"
import SkillMap, { regionStatuses, snakeCell, type MapRegion, type RegionStatus } from "./SkillMap"

describe("ConceptNode", () => {
  it("is a dot row: a state dot, the title, and an aria-label with mastery and state", () => {
    for (const state of ["mastered", "fading", "started", "new", "locked"] as const) {
      const html = renderToStaticMarkup(<ConceptNode title="Ownership and moves" mastery={72} state={state} />)
      expect(html).toContain(`r-dot r-dot-${state}`)
      expect(html).toContain(`aria-label="Ownership and moves, 72%, ${state}"`)
      expect(html).toContain(">Ownership and moves<")
    }
  })
  it("marks the current lesson's concept", () => {
    const html = renderToStaticMarkup(<ConceptNode title="Slices" mastery={10} state="started" current />)
    expect(html).toContain("r-map-concept-current")
    expect(html).toContain("current lesson")
  })
  it("hides the percent on a locked or new concept", () => {
    expect(renderToStaticMarkup(<ConceptNode title="A" mastery={0} state="locked" />)).not.toContain("0%<")
    expect(renderToStaticMarkup(<ConceptNode title="A" mastery={0} state="new" />)).not.toContain("0%<")
    expect(renderToStaticMarkup(<ConceptNode title="A" mastery={64} state="fading" />)).toContain(">64%<")
  })
})

describe("snakeCell", () => {
  it("runs row 1 left to right and row 2 right to left, joining 05 to 06 downwards", () => {
    const cells = Array.from({ length: 10 }, (_, i) => snakeCell(i, 10))
    expect(cells.map((c) => c.col)).toEqual([1, 2, 3, 4, 5, 5, 4, 3, 2, 1])
    expect(cells.map((c) => c.row)).toEqual([1, 1, 1, 1, 1, 2, 2, 2, 2, 2])
    expect(cells.map((c) => c.conn)).toEqual([
      "right",
      "right",
      "right",
      "right",
      "down",
      "left",
      "left",
      "left",
      "left",
      null,
    ])
  })
})

describe("regionStatuses", () => {
  const ids = ["a", "b", "c", "d"]
  it("current is the position's module; beaten bosses read beaten; the rest open or locked", () => {
    expect(regionStatuses(ids, ["a", "b", "c"], new Set(["a", "b"]), "c")).toEqual([
      { status: "beaten", bossBeaten: true },
      { status: "beaten", bossBeaten: true },
      { status: "current", bossBeaten: false },
      { status: "locked", bossBeaten: false },
    ])
  })
  it("the position wins over beaten, and no position means no 'you are here'", () => {
    expect(regionStatuses(ids, ["a", "b"], new Set(["a"]), "a").map((s) => s.status)).toEqual([
      "current",
      "open",
      "locked",
      "locked",
    ])
    expect(regionStatuses(ids, ["a", "b"], new Set(["a"]), null).map((s) => s.status)).toEqual([
      "beaten",
      "open",
      "locked",
      "locked",
    ])
  })
  it("a beaten boss in a locked module does not show as beaten", () => {
    expect(regionStatuses(ids, ["a"], new Set(["c"]), "a")[2]).toEqual({ status: "locked", bossBeaten: false })
  })
})

const region = (n: number, status: RegionStatus, extra: Partial<MapRegion> = {}): MapRegion => ({
  id: `m${n}`,
  number: n,
  title: `Module ${n} title`,
  boss: `Boss ${n}`,
  mastery: 0,
  status,
  bossBeaten: status === "beaten",
  concepts: [{ id: `c${n}`, title: `Concept ${n}`, mastery: 0, state: "new" }],
  side: [],
  ...extra,
})

const regions: MapRegion[] = [
  region(1, "beaten", {
    mastery: 64,
    concepts: [
      { id: "c1", title: "Variables", mastery: 90, state: "mastered" },
      { id: "c2", title: "Types", mastery: 40, state: "fading" },
    ],
  }),
  region(2, "current", {
    concepts: [
      { id: "c3", title: "Loops", mastery: 10, state: "started", current: true },
      { id: "c4", title: "Match", mastery: 0, state: "new" },
    ],
    side: [{ id: "l1", title: "Extra drill", kind: "remedial" }],
  }),
  region(3, "open"),
  region(4, "locked", { concepts: [{ id: "c5", title: "Moves", mastery: 0, state: "new" }] }),
  ...[5, 6, 7, 8, 9, 10].map((n) => region(n, "locked")),
]

describe("SkillMap", () => {
  const html = renderToStaticMarkup(<SkillMap track="Rust Foundations" regions={regions} />)
  const card = (n: number) => {
    const start = html.indexOf(`data-region="m${n}"`)
    const end = html.indexOf("data-region=", start + 1)
    return html.slice(start, end < 0 ? undefined : end)
  }

  it("has the kicker with the beaten count, the heading and the legend", () => {
    expect(html).toContain("Track · Rust Foundations · 1 of 10 regions")
    expect(html).toContain("Skill map</h1>")
    for (const s of ["mastered", "fading", "started", "new", "locked"]) {
      expect(html).toContain(`r-dot r-dot-${s}`)
      expect(html).toMatch(new RegExp(`r-dot-${s}"[^>]*></span>${s}<`))
    }
  })

  it("places cards in the snake via data attributes, in backbone order", () => {
    expect(card(1)).toContain('data-row="1" data-col="1" data-conn="right"')
    expect(card(5)).toContain('data-row="1" data-col="5" data-conn="down"')
    expect(card(6)).toContain('data-row="2" data-col="5" data-conn="left"')
    expect(card(10)).toContain('data-row="2" data-col="1"')
    expect(card(10)).not.toContain("data-conn=")
    const order = [...html.matchAll(/data-region="(m\d+)"/g)].map((m) => m[1])
    expect(order).toEqual(regions.map((r) => r.id))
  })

  it("draws a connector solid when the next region is unlocked", () => {
    expect(card(1)).toContain('data-conn-on="true"')
    expect(card(2)).toContain('data-conn-on="true"')
    expect(card(3)).toContain('data-conn-on="false"')
  })

  it("labels status: boss beaten, you are here, locked", () => {
    expect(card(1)).toContain(">boss beaten<")
    expect(card(2)).toContain(">you are here<")
    expect(card(3)).toContain(">open<")
    expect(card(4)).toContain(">locked<")
    expect(card(2)).toContain('aria-current="step"')
  })

  it("links unlocked cards to their learn page; locked cards stay plain", () => {
    expect(card(1)).toContain('href="/rustly/learn/m1"')
    expect(card(2)).toContain('href="/rustly/learn/m2"')
    expect(card(3)).toContain('href="/rustly/learn/m3"')
    expect(card(4)).not.toContain("href=")
  })

  it("renders dot classes per state and locks a locked region's dots", () => {
    expect(card(1)).toContain("r-dot r-dot-mastered")
    expect(card(1)).toContain("r-dot r-dot-fading")
    expect(card(2)).toContain("r-dot r-dot-started")
    expect(card(2)).toContain("r-dot r-dot-new")
    expect(card(4)).toContain("r-dot r-dot-locked")
    expect(card(4)).toContain('aria-label="Moves, 0%, locked"')
    expect(card(2)).toContain("r-map-concept-current")
  })

  it("boss bar: solid with a check when beaten, outlined with swords otherwise, lock when locked", () => {
    expect(card(1)).toContain('data-boss="beaten"')
    expect(card(1)).toContain("lucide-check")
    expect(card(2)).toContain('data-boss="current"')
    expect(card(2)).toContain("lucide-swords")
    expect(card(3)).toContain('data-boss="current"')
    expect(card(4)).toContain('data-boss="locked"')
    expect(card(4)).toContain("lucide-lock")
    expect(card(1)).toContain("boss · Boss 1")
  })

  it("a locked card says how to unlock it", () => {
    expect(card(4)).toContain("beat the Module 3 boss to unlock")
    expect(card(1)).not.toContain("to unlock")
  })

  it("shows plan side lessons after the concepts", () => {
    const c2 = card(2)
    expect(c2).toContain("Extra drill")
    expect(c2).toContain("r-map-side")
    expect(c2).toContain("remedial")
    expect(c2.indexOf("Extra drill")).toBeGreaterThan(c2.indexOf("Match"))
    expect(c2.indexOf("Extra drill")).toBeLessThan(c2.indexOf('data-boss="'))
  })

  it("the footnote only claims what the app does", () => {
    expect(html).toContain("a node fills in at 80% mastery")
    expect(html).toContain("beating a region’s boss unlocks the next")
    expect(html).toContain("fading and started nodes come back in review sets")
  })
})
