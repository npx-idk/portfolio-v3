import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import Rail, { type RailData } from "./Rail"

const data: RailData = {
  lesson: { title: "Hello, Cargo", minutes: 20, moduleId: "getting-started", moduleLabel: "Module 1" },
  spent: 0,
  cap: 1,
  over: false,
  notes: [],
  xp: { total: 170, level: 2, name: "Cargo Cadet", floor: 100, next: 240 },
  reviewDue: false,
}
const noop = async () => {}

describe("Rail current lesson", () => {
  it("on the lesson's own module page: a Start this lesson button, not a link to the same page", () => {
    const html = renderToStaticMarkup(
      <Rail mascot="idle" data={data} deleteNote={noop} moduleId="getting-started" onStartLesson={() => {}} />,
    )
    expect(html).toContain("Hello, Cargo")
    expect(html).toContain("Start this lesson")
    expect(html).not.toContain('href="/rustly/learn/getting-started"')
  })
  it("on another module page: a link to the lesson's module", () => {
    const html = renderToStaticMarkup(
      <Rail mascot="idle" data={data} deleteNote={noop} moduleId="ownership-borrowing" onStartLesson={() => {}} />,
    )
    expect(html).toContain('href="/rustly/learn/getting-started"')
    expect(html).not.toContain("Start this lesson")
  })
  it("disables the button while the tutor is busy", () => {
    const html = renderToStaticMarkup(
      <Rail mascot="idle" data={data} deleteNote={noop} moduleId="getting-started" onStartLesson={() => {}} startDisabled />,
    )
    expect(html).toMatch(/<button[^>]*disabled[^>]*>Start this lesson/)
  })
})

describe("Rail XP", () => {
  it("shows the level name and an XP meter", () => {
    const html = renderToStaticMarkup(
      <Rail mascot="idle" data={data} deleteNote={noop} moduleId="getting-started" onStartLesson={() => {}} />,
    )
    expect(html).toContain("Cargo Cadet")
    expect(html).toContain("170 / 240 XP")
    expect(html).toContain('role="meter"')
  })
})

describe("Rail review", () => {
  it("offers Start a review only when something is due", () => {
    const due = renderToStaticMarkup(
      <Rail
        mascot="idle"
        data={{ ...data, reviewDue: true }}
        deleteNote={noop}
        moduleId="ownership-borrowing"
        onStartLesson={() => {}}
        onStartReview={() => {}}
      />,
    )
    expect(due).toContain("Start a review")
    const none = renderToStaticMarkup(
      <Rail mascot="idle" data={data} deleteNote={noop} moduleId="getting-started" onStartLesson={() => {}} onStartReview={() => {}} />,
    )
    expect(none).not.toContain("Start a review")
  })
  it("disables it while the tutor is busy", () => {
    const html = renderToStaticMarkup(
      <Rail
        mascot="idle"
        data={{ ...data, reviewDue: true }}
        deleteNote={noop}
        moduleId="getting-started"
        onStartLesson={() => {}}
        onStartReview={() => {}}
        startDisabled
      />,
    )
    expect(html).toMatch(/<button[^>]*disabled[^>]*>Start a review/)
  })
})
