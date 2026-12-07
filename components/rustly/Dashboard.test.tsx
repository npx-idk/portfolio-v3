import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import CourseHeader from "./CourseHeader"
import RecentExercises from "./RecentExercises"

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
