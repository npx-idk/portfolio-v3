import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import CourseHeader from "./CourseHeader"
import ModuleList from "./ModuleList"
import RecentExercises from "./RecentExercises"
import StreakChip from "./StreakChip"
import XpBar from "./XpBar"

describe("XpBar", () => {
  it("shows the level name, numbers and a meter width", () => {
    const html = renderToStaticMarkup(<XpBar total={170} level={{ level: 2, name: "Cargo Cadet", floor: 100, next: 240 }} />)
    expect(html).toContain("Cargo Cadet")
    expect(html).toContain("170 / 240 XP")
    expect(html).toContain('role="meter"')
    expect(html).toContain('aria-valuenow="170"')
    expect(html).toContain('aria-valuemin="100"')
    expect(html).toContain('aria-valuemax="240"')
    expect(html).toContain("width:50%")
  })
  it("at max level shows total and a full bar", () => {
    const html = renderToStaticMarkup(<XpBar total={3000} level={{ level: 8, name: "Ferris Knight", floor: 2430, next: null }} />)
    expect(html).toContain("3000 XP · max level")
    expect(html).toContain("width:100%")
  })
})

describe("StreakChip", () => {
  const chip = (current: number, freezes: number) =>
    renderToStaticMarkup(<StreakChip current={current} freezes={freezes} />)
  it("reads for 0, 1 and 5 days and freezes", () => {
    expect(chip(0, 0)).toContain("No streak yet")
    expect(chip(1, 0)).toContain("1-day streak")
    expect(chip(5, 0)).toContain("5-day streak")
    expect(chip(5, 0)).not.toContain("freeze")
    expect(chip(5, 1)).toContain("5-day streak · 1 freeze")
    expect(chip(5, 2)).toContain("5-day streak · 2 freezes")
  })
})

describe("ModuleList", () => {
  it("shows done / total lessons, the current module and the boss title", () => {
    const html = renderToStaticMarkup(
      <ModuleList
        currentId="m2"
        modules={[
          { id: "m1", number: 1, title: "Basics", boss: "Boss: Guess", done: 3, total: 3 },
          { id: "m2", number: 2, title: "Ownership", boss: "Boss: Moves", done: 1, total: 4 },
          { id: "m3", number: 3, title: "Traits", boss: "Boss: Shapes", done: 0, total: 0 },
        ]}
      />,
    )
    expect(html).toContain("3 / 3 lessons")
    expect(html).toContain("1 / 4 lessons")
    expect(html).toContain("Planned later")
    expect(html).toContain("Boss: Moves")
    expect(html).toContain('aria-current="step"')
    expect(html).toContain('href="/rustly/learn/m2"')
  })
})

describe("ModuleList mastery", () => {
  it("shows a percent, or Locked for a locked module", () => {
    const html = renderToStaticMarkup(
      <ModuleList
        modules={[
          { id: "m1", number: 1, title: "Basics", boss: "Boss: Guess", done: 1, total: 2, mastery: 64.4 },
          { id: "m2", number: 2, title: "Ownership", boss: "Boss: Moves", done: 0, total: 0, locked: true },
        ]}
      />,
    )
    expect(html).toContain("64%")
    expect(html).toContain("Locked")
  })
})

describe("RecentExercises", () => {
  it("lists number, title, verification and a download link", () => {
    const html = renderToStaticMarkup(
      <RecentExercises
        items={[{ id: "x1", number: 2, title: "Fix the move", kind: "fix", verification: "verified" }]}
      />,
    )
    expect(html).toContain("02")
    expect(html).toContain("Fix the move")
    expect(html).toContain("verified")
    expect(html).toContain('href="/api/rustly/exercises/x1/download"')
  })
  it("renders nothing when there are none", () => {
    expect(renderToStaticMarkup(<RecentExercises items={[]} />)).toBe("")
  })
})

describe("CourseHeader (fix 10)", () => {
  it("wraps at phone width: flex-wrap with a small row gap, and keeps its links", () => {
    const html = renderToStaticMarkup(<CourseHeader track="Rust Foundations" version={3} />)
    expect(html).toMatch(/<div class="[^"]*\bflex-wrap\b[^"]*\bgap-y-1\b[^"]*"/)
    expect(html).toContain("Course · Rust Foundations")
    expect(html).toContain('href="/rustly/map"')
    expect(html).toContain("Plan v3 · Plan history")
    expect(html).toContain('href="/rustly/settings"')
  })
})
