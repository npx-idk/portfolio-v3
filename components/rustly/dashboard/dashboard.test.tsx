import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import ActivityGrid from "./ActivityGrid"
import { formatMinutes, kickerDate } from "./format"
import Headline from "./Headline"
import MasteryList, { masteryGroups } from "./MasteryList"
import ModuleList from "./ModuleList"
import NextUpCard from "./NextUpCard"
import SkillStrip, { stripStates } from "./SkillStrip"
import StatsCard from "./StatsCard"
import WeeklyGoalRing from "./WeeklyGoalRing"

const count = (html: string, needle: string) => html.split(needle).length - 1

describe("format", () => {
  it("formats minutes as 9h 20m, 45m or 0m", () => {
    expect(formatMinutes(560)).toBe("9h 20m")
    expect(formatMinutes(45)).toBe("45m")
    expect(formatMinutes(120)).toBe("2h 0m")
    expect(formatMinutes(0)).toBe("0m")
  })
  it("reads the date as SATURDAY 5 DEC in UTC", () => {
    expect(kickerDate(new Date("2026-12-05T21:40:00Z"))).toBe("Saturday 5 Dec")
    expect(kickerDate(new Date("2026-12-06T00:10:00Z"))).toBe("Sunday 6 Dec")
  })
})

describe("Headline", () => {
  const props = {
    now: new Date("2026-12-05T12:00:00Z"),
    sessions: 23,
    title: "Borrowing and references",
    streak: 6,
    freezes: 1,
    level: { level: 3, name: "Shell Scout" },
  }
  it("shows the date, session count, headline and chips", () => {
    const html = renderToStaticMarkup(<Headline {...props} />)
    expect(html).toContain("Saturday 5 Dec · Session 23")
    expect(html).toContain("Borrowing and references, today.")
    expect(html).toMatch(/<h1[^>]*>Borrowing and references, today\.<\/h1>/)
    expect(html).toContain(">6</b> day streak")
    expect(html).toContain(">1</b> freeze")
    expect(html).toContain(">LVL 3</b> shell scout")
  })
  it("leaves out the session part with no sessions and pluralises freezes", () => {
    const html = renderToStaticMarkup(<Headline {...props} sessions={0} streak={0} freezes={2} title="Rust" />)
    expect(html).toContain("Saturday 5 Dec<")
    expect(html).not.toContain("Session")
    expect(html).toContain("Rust, today.")
    expect(html).toContain(">0</b> day streak")
    expect(html).toContain(">2</b> freezes")
  })
})

describe("NextUpCard", () => {
  const props = {
    minutes: 25,
    title: "& and &mut",
    exercise: "04-ownership-02",
    href: "/rustly/learn/ownership-borrowing",
    reviewCount: 2,
  }
  it("shows the minutes, title, route, resume link and review link", () => {
    const html = renderToStaticMarkup(<NextUpCard {...props} />)
    expect(html).toContain("Next up · ~25 min")
    expect(html).toContain("&amp; and &amp;mut")
    expect(html).toContain("Teach → check question → exercise: 04-ownership-02")
    expect(html).toMatch(/<a[^>]*href="\/rustly\/learn\/ownership-borrowing"[^>]*>Resume with the tutor →<\/a>/)
    expect(html).toMatch(/<a[^>]*href="\/rustly\/learn\/ownership-borrowing\?review=1"[^>]*>or review 2 concepts<\/a>/)
    expect(html).not.toContain("Ferris")
  })
  it("says concept for one, and shows no review link at 0", () => {
    expect(renderToStaticMarkup(<NextUpCard {...props} reviewCount={1} />)).toContain("or review 1 concept<")
    const none = renderToStaticMarkup(<NextUpCard {...props} reviewCount={0} />)
    expect(none).not.toContain("review")
  })
  it("with no lesson left, offers the tutor to plan what comes next", () => {
    const html = renderToStaticMarkup(<NextUpCard done href="/rustly/learn/final-project" reviewCount={0} />)
    expect(html).toContain("Every planned lesson is done")
    expect(html).toContain('href="/rustly/learn/final-project"')
    expect(html).not.toContain("~")
  })
})

describe("WeeklyGoalRing", () => {
  it("has a meter with the sessions and a 60% arc for 3 of 5", () => {
    const html = renderToStaticMarkup(<WeeklyGoalRing done={3} goal={5} />)
    expect(html).toContain('role="meter"')
    expect(html).toContain('aria-valuenow="3"')
    expect(html).toContain('aria-valuemin="0"')
    expect(html).toContain('aria-valuemax="5"')
    expect(html).toContain('aria-label="Weekly goal: 3 of 5 sessions"')
    expect(html).toContain('data-pct="60"')
    expect(html).toContain("3/5")
    expect(html).toContain("Weekly goal")
  })
  it("is empty at 0 and full past the goal", () => {
    expect(renderToStaticMarkup(<WeeklyGoalRing done={0} goal={5} />)).toContain('data-pct="0"')
    expect(renderToStaticMarkup(<WeeklyGoalRing done={0} goal={5} />)).toContain("0/5")
    expect(renderToStaticMarkup(<WeeklyGoalRing done={7} goal={5} />)).toContain('data-pct="100"')
  })
})

describe("StatsCard", () => {
  it("shows the level, xp, and the three stats", () => {
    const html = renderToStaticMarkup(
      <StatsCard
        total={640}
        level={{ level: 3, name: "Shell Scout", floor: 240, next: 440 }}
        exercisesPassed={14}
        timeSpentMinutes={560}
        firstTryPasses={8}
      />,
    )
    expect(html).toContain("LVL 3 · Shell Scout")
    expect(html).toContain("640 / 440 xp")
    expect(html).toContain('role="meter"')
    expect(html).toContain(">14<")
    expect(html).toContain(">9h 20m<")
    expect(html).toContain(">8<")
    expect(html).toContain("exercises passed")
    expect(html).toContain("first-try passes")
  })
  it("reads for a new learner and at max level", () => {
    const fresh = renderToStaticMarkup(
      <StatsCard total={0} level={{ level: 1, name: "Rookie Crab", floor: 0, next: 100 }} exercisesPassed={0} timeSpentMinutes={0} firstTryPasses={0} />,
    )
    expect(fresh).toContain("0 / 100 xp")
    expect(fresh).toContain("width:0%")
    expect(fresh).toContain(">0m<")
    const max = renderToStaticMarkup(
      <StatsCard total={3000} level={{ level: 8, name: "Ferris Knight", floor: 2430, next: null }} exercisesPassed={1} timeSpentMinutes={1} firstTryPasses={1} />,
    )
    expect(max).toContain("3000 xp · max level")
    expect(max).toContain("width:100%")
  })
})

describe("MasteryList", () => {
  const concepts = [
    { id: "a", title: "Cargo", mastery: 96, state: "mastered" as const },
    { id: "b", title: "Loops", mastery: 58, state: "fading" as const },
    { id: "c", title: "Tuples", mastery: 40, state: "started" as const },
    { id: "d", title: "Slices", mastery: 0, state: "new" as const },
    { id: "e", title: "Shadowing", mastery: 88, state: "mastered" as const },
  ]
  it("groups strong, needs review and not started, strongest first", () => {
    const g = masteryGroups(concepts)
    expect(g.map((x) => [x.label, x.items.map((i) => i.id)])).toEqual([
      ["strong", ["a", "e"]],
      ["needs review", ["b", "c"]],
      ["not started", ["d"]],
    ])
  })
  it("renders counts, bars and percents, a dash for not started", () => {
    const html = renderToStaticMarkup(<MasteryList concepts={concepts} />)
    expect(html).toContain("strong · 2")
    expect(html).toContain("needs review · 2")
    expect(html).toContain("not started · 1")
    expect(html).toContain("96%")
    expect(html).toContain("width:58%")
    expect(html).toContain("—")
  })
  it("hides empty groups and caps each group with a link to the map", () => {
    const many = Array.from({ length: 7 }, (_, i) => ({ id: `m${i}`, title: `C${i}`, mastery: 90, state: "mastered" as const }))
    const html = renderToStaticMarkup(<MasteryList concepts={many} />)
    expect(html).toContain("strong · 7")
    expect(html).not.toContain("needs review")
    expect(count(html, 'data-concept="')).toBe(5)
    expect(html).toContain("+2 more on the skill map")
    expect(html).toContain('href="/rustly/map"')
  })
  it("has an empty state", () => {
    expect(renderToStaticMarkup(<MasteryList concepts={[]} />)).toContain("No concepts yet")
  })
})

describe("ActivityGrid", () => {
  const grid = Array.from({ length: 84 }, (_, i) => ({
    date: new Date(Date.UTC(2026, 8, 14 + i)).toISOString().slice(0, 10),
    level: (i % 5) as 0 | 1 | 2 | 3 | 4,
  }))
  it("has 84 cells with their levels, oldest first, and the header", () => {
    const html = renderToStaticMarkup(<ActivityGrid grid={grid} sessions={23} longestStreak={9} />)
    expect(count(html, "data-level=")).toBe(84)
    for (const lv of [0, 1, 2, 3, 4]) expect(count(html, `data-level="${lv}"`)).toBeGreaterThan(15)
    expect(html.indexOf('data-date="2026-09-14"')).toBeLessThan(html.indexOf('data-date="2026-12-06"'))
    expect(html).toContain("Last 12 weeks")
    expect(html).toContain("23 sessions · longest streak 9")
  })
  it("is all empty for a new learner", () => {
    const empty = grid.map((c) => ({ ...c, level: 0 as const }))
    const html = renderToStaticMarkup(<ActivityGrid grid={empty} sessions={0} longestStreak={0} />)
    expect(count(html, 'data-level="0"')).toBe(84)
    expect(html).toContain("0 sessions · longest streak 0")
    expect(renderToStaticMarkup(<ActivityGrid grid={empty} sessions={1} longestStreak={1} />)).toContain("1 session ·")
  })
})

describe("SkillStrip", () => {
  const ids = ["m1", "m2", "m3", "m4", "m5"]
  it("done means the boss is beaten; current is the position's module only", () => {
    const beaten = new Set(["m1", "m2", "m3"])
    expect(stripStates(ids, ["m1", "m2", "m3", "m4"], beaten, "m4")).toEqual(["done", "done", "done", "current", "locked"])
    expect(stripStates(ids, ["m1"], new Set(), "m1")).toEqual(["current", "locked", "locked", "locked", "locked"])
  })
  it("with no position nothing is current; an unlocked, unbeaten module is open", () => {
    expect(stripStates(ids, ["m1", "m2"], new Set(["m1"]), null)).toEqual(["done", "open", "locked", "locked", "locked"])
    expect(stripStates(ids, ["m1", "m2", "m3"], new Set(["m1", "m2"]), "m2")).toEqual(["done", "current", "open", "locked", "locked"])
  })
  it("a beaten boss is done even when the next module is unlocked by nothing else", () => {
    expect(stripStates(ids, ["m1", "m2"], new Set(["m1", "m2"]), "m1")).toEqual(["current", "done", "locked", "locked", "locked"])
  })
  it("renders 10 squares in order with labels and a map link", () => {
    const modules = Array.from({ length: 10 }, (_, i) => ({ id: `m${i + 1}`, number: i + 1, label: `l${i + 1}`, title: `T${i + 1}` }))
    const html = renderToStaticMarkup(
      <SkillStrip track="Rust Foundations" modules={modules} states={stripStates(modules.map((m) => m.id), ["m1", "m2"], new Set(["m1"]), "m2")} />,
    )
    expect(count(html, "data-state=")).toBe(10)
    expect(count(html, 'data-state="done"')).toBe(1)
    expect(count(html, 'data-state="current"')).toBe(1)
    expect(count(html, 'data-state="locked"')).toBe(8)
    expect(html).toContain("1 l1")
    expect(html).toContain("10 l10")
    expect(html).toContain("Skill map · Rust Foundations")
    expect(html).toMatch(/<a[^>]*href="\/rustly\/map"[^>]*>open map →<\/a>/)
    expect(html).toContain('aria-current="step"')
  })
  it("links unlocked squares to their module and says locked on the rest", () => {
    const modules = Array.from({ length: 3 }, (_, i) => ({ id: `m${i + 1}`, number: i + 1, label: `l${i + 1}`, title: `T${i + 1}` }))
    const html = renderToStaticMarkup(
      <SkillStrip track="R" modules={modules} states={["done", "current", "locked"]} />,
    )
    expect(html).toMatch(/<a[^>]*href="\/rustly\/learn\/m1"/)
    expect(html).toMatch(/<a[^>]*href="\/rustly\/learn\/m2"/)
    expect(html).not.toContain('href="/rustly/learn/m3"')
    expect(html).toMatch(/3 l3<span class="sr-only">, locked<\/span>/)
    expect(html).toContain('title="3. T3 (locked)"')
  })
})

describe("ModuleList", () => {
  const rows = [
    { id: "m1", number: 1, title: "Basics", boss: "Boss: Guess", done: 3, total: 3 },
    { id: "m2", number: 2, title: "Ownership", boss: "Boss: Moves", done: 1, total: 4 },
    { id: "m3", number: 3, title: "Traits", boss: "Boss: Shapes", done: 0, total: 0, locked: true },
  ]
  it("shows lessons done / total, the boss, Locked and Planned later, current in bold", () => {
    const html = renderToStaticMarkup(<ModuleList modules={rows} currentId="m2" />)
    expect(html).toContain("Modules")
    expect(html).toContain("3 / 3 lessons")
    expect(html).toContain("1 / 4 lessons")
    expect(html).toContain("Planned later · Locked")
    expect(html).toContain("Boss: Moves")
    expect(html).toMatch(/<a aria-current="step"[^>]*href="\/rustly\/learn\/m2"/)
    expect(html).toMatch(/aria-current="step"[^>]*>[^]*?<span class="[^"]*font-semibold[^"]*">Ownership<\/span>/)
    expect(html).toContain('href="/rustly/learn/m1"')
    expect(html).not.toContain('href="/rustly/learn/m3"')
  })
})

describe("DashboardView", () => {
  it("a new learner with a plan sees every section with empty states", async () => {
    const { default: DashboardView } = await import("./DashboardView")
    const grid = Array.from({ length: 84 }, (_, i) => ({ date: `d${i}`, level: 0 as const }))
    const html = renderToStaticMarkup(
      <DashboardView
        d={{
          now: new Date("2026-12-06T09:00:00Z"),
          track: "Rust Foundations",
          planVersion: 1,
          headline: "Toolchain and rustup",
          streak: { current: 0, best: 0, freezes: 0 },
          level: { level: 1, name: "Rookie Crab", floor: 0, next: 100 },
          xpTotal: 0,
          stats: { exercisesPassed: 0, firstTryPasses: 0 },
          activity: { sessionsTotal: 0, thisWeek: { done: 0, goal: 5 }, timeSpentMinutes: 0, grid },
          next: { minutes: 20, title: "Install Rust", exercise: "hello-cargo" },
          learnHref: "/rustly/learn/getting-started",
          reviewCount: 0,
          mastery: [{ id: "c", title: "Cargo", mastery: 0, state: "new" }],
          strip: {
            modules: [
              { id: "a", number: 1, label: "start", title: "Getting started" },
              { id: "b", number: 2, label: "types", title: "Values" },
            ],
            states: ["current", "locked"],
          },
          modules: [{ id: "a", number: 1, title: "Getting started", boss: "Boss: Hello", done: 0, total: 3 }],
          currentModuleId: "a",
          badges: [],
          recent: [],
          budget: { spent: 0, cap: 1, over: false },
        }}
      />,
    )
    expect(html).toContain("Toolchain and rustup, today.")
    expect(html).toContain("0/5")
    expect(html).toContain("0 sessions · longest streak 0")
    expect(count(html, 'data-level="0"')).toBe(84)
    expect(html).toContain("not started · 1")
    expect(html).toContain("Resume with the tutor")
    expect(html).not.toContain("fading")
    expect(html).toContain('href="/rustly/plan"')
    expect(html).toContain('href="/rustly/settings"')
    expect(html).toContain("0 / 3 lessons")
  })
})
