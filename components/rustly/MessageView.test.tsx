import { isValidElement, type ReactElement, type ReactNode } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import type { CargoResult } from "@/lib/rustly/cargo-output"
import type { Plan } from "@/lib/rustly/plan"
import type { TutorUIMessage } from "@/lib/rustly/tutor/agent"
import { NOT_RUN, UNANSWERED } from "@/lib/rustly/tutor/history"
import MessageView, { TutorResponse } from "./MessageView"
import { LEARNER_CHANGE_REASON, type ModuleInfo } from "./PlanCard"
import { KEEP_PLAN_REASON } from "./PlanChangeCard"
import { CargoCard, explainMessage } from "./ToolCard"

function assistant(parts: TutorUIMessage["parts"]): TutorUIMessage {
  return { id: "a1", role: "assistant", parts }
}

const modules: ModuleInfo[] = [
  { id: "getting-started", number: 1, title: "Getting started" },
  { id: "ownership", number: 2, title: "Ownership and borrowing" },
  { id: "traits", number: 3, title: "Traits and generics" },
]

const plan: Plan = {
  learner: { background: "TS", goals: "CLI tools", hoursPerWeek: 4 },
  modules: [
    {
      moduleId: "getting-started",
      detail: "lessons",
      lessons: [
        { id: "gs-1", title: "Hello cargo", goal: "g", concepts: [], exercise: "e", minutes: 30, kind: "core" },
      ],
    },
    {
      moduleId: "ownership",
      detail: "lessons",
      lessons: [{ id: "own-1", title: "Moves", goal: "g", concepts: [], exercise: "e", minutes: 45, kind: "core" }],
    },
    { moduleId: "traits", detail: "outline", lessons: [], outline: "Shared behaviour." },
  ],
}

type Part = TutorUIMessage["parts"][number]

function planPart(extra: Record<string, unknown>): Part {
  return {
    type: "tool-draftPlan",
    toolCallId: "call-plan",
    input: { plan, reason: "You know TypeScript, so we start with ownership." },
    ...extra,
  } as Part
}

function render(message: TutorUIMessage): string {
  return renderToStaticMarkup(<MessageView message={message} modules={modules} busy={false} onApproval={() => {}} />)
}

const changed: Plan = structuredClone(plan)
changed.modules[1].lessons.unshift({
  id: "own-0",
  title: "Moves, slowly",
  goal: "g",
  concepts: [],
  exercise: "e",
  minutes: 20,
  kind: "remedial",
})

function changePart(extra: Record<string, unknown>): Part {
  return {
    type: "tool-proposePlanChange",
    toolCallId: "call-change",
    input: { plan: changed, reason: "E0382 came up three times.", trigger: "repeated-error" },
    ...extra,
  } as Part
}

function renderWithPlan(message: TutorUIMessage): string {
  return renderToStaticMarkup(
    <MessageView message={message} modules={modules} currentPlan={plan} busy={false} onApproval={() => {}} />,
  )
}

describe("MessageView plan change card", () => {
  it("shows the reason, the diff grouped by module, and both actions while waiting", () => {
    const html = renderWithPlan(
      assistant([changePart({ state: "approval-requested", approval: { id: "ap-1" } })]),
    )
    expect(html).toContain("E0382 came up three times.")
    expect(html).toContain("Ownership and borrowing")
    expect(html).toContain("Moves, slowly")
    expect(html).toContain("Accept change")
    expect(html).toContain("Keep my plan")
    expect(html).not.toContain("Approve plan")
  })

  it("accepted: one line with the new version", () => {
    const html = renderWithPlan(
      assistant([
        changePart({
          state: "output-available",
          approval: { id: "ap-1", approved: true },
          output: { saved: true, version: 3, diff: [] },
        }),
      ]),
    )
    expect(html).toContain("Plan updated · version 3")
    expect(html).not.toContain("Moves, slowly")
  })

  it("declined: says the plan was kept", () => {
    const html = renderWithPlan(
      assistant([
        changePart({ state: "output-denied", approval: { id: "ap-1", approved: false, reason: KEEP_PLAN_REASON } }),
      ]),
    )
    expect(html).toContain("Kept your plan")
  })

  it("a change that ran without asking (rule broken) shows as a tool call, not a card", () => {
    const html = renderWithPlan(
      assistant([changePart({ state: "output-available", output: { saved: false, violations: ["x"] } })]),
    )
    expect(html).not.toContain("Accept change")
  })
})

describe("MessageView", () => {
  it("renders raw HTML in model text as text, not as an element", () => {
    const html = render(assistant([{ type: "text", text: "Hi <img src=x onerror=alert(1)>" }]))
    expect(html).not.toMatch(/<img/i)
    expect(html).toContain("Hi &lt;img")
  })

  it("drops javascript: links", () => {
    const html = render(assistant([{ type: "text", text: "Click [x](javascript:alert(1)) now" }]))
    expect(html).not.toMatch(/href="javascript:/i)
    expect(html).not.toMatch(/javascript:alert/i)
  })

  it("opens normal links in a new tab without an opener", () => {
    const html = renderToStaticMarkup(<TutorResponse text="See [the book](https://doc.rust-lang.org/book/)" />)
    expect(html).toContain('href="https://doc.rust-lang.org/book/"')
    expect(html).toContain('target="_blank"')
    expect(html).toMatch(/rel="noopener noreferrer"/)
  })

  it("renders the text of a fenced rust block", () => {
    const html = render(assistant([{ type: "text", text: "```rust\nfn main() { let answer = 42; }\n```" }]))
    expect(html).toContain("answer")
    expect(html).toContain("42")
    expect(html).toContain('aria-label="Copy code"')
  })

  it("renders a user message's text", () => {
    const html = render({
      id: "u1",
      role: "user",
      parts: [{ type: "text", text: "Why does my borrow fail?" }],
    })
    expect(html).toContain("Why does my borrow fail?")
  })

  it("still renders the cargo card for a data-cargo part", () => {
    const result: CargoResult = {
      kind: "build",
      status: "compile_error",
      tests: [],
      passed: 0,
      failed: 0,
      diagnostics: [
        {
          level: "error",
          code: "E0382",
          message: "borrow of moved value",
          file: "src/main.rs",
          line: 5,
          snippet: "",
        },
      ],
      truncated: false,
    }
    const html = render(assistant([{ type: "data-cargo", id: "c1", data: result }]))
    expect(html).toContain("E0382")
    expect(html).toContain('data-tool="cargo"')
  })

  it("shows a plan awaiting approval with its modules and both actions", () => {
    const html = render(assistant([planPart({ state: "approval-requested", approval: { id: "ap-1" } })]))
    expect(html).toContain("Getting started")
    expect(html).toContain("Ownership and borrowing")
    expect(html).toContain("Hello cargo")
    expect(html).toContain("Approve plan")
    expect(html).toContain("Change something")
  })

  it("shows an approved, saved plan as accepted, without the actions", () => {
    const html = render(
      assistant([
        planPart({
          state: "output-available",
          approval: { id: "ap-1", approved: true },
          output: { saved: true, version: 2 },
        }),
      ]),
    )
    expect(html).toMatch(/approved/i)
    expect(html).not.toContain("Approve plan")
    expect(html).not.toContain("Change something")
  })

  it("shows a plan the learner declined as their request for changes, without the actions", () => {
    const html = render(
      assistant([
        planPart({
          state: "output-denied",
          approval: { id: "ap-1", approved: false, reason: LEARNER_CHANGE_REASON },
        }),
      ]),
    )
    expect(html).toMatch(/asked for changes/i)
    expect(html).not.toContain("Approve plan")
  })

  it("shows reasoning behind a collapsed Thinking trigger", () => {
    const html = render(assistant([{ type: "reasoning", text: "The learner moved `s`.", state: "done" }]))
    expect(html).toContain("Thinking")
  })

  it("renders nothing for a reasoning part with empty text", () => {
    const html = render(assistant([{ type: "reasoning", text: "  ", state: "done" }]))
    expect(html).not.toContain("Thinking")
  })

  it("renders raw HTML in reasoning as text", () => {
    const html = render(
      assistant([{ type: "reasoning", text: "Hmm <img src=x onerror=alert(1)>", state: "done" }]),
    )
    expect(html).not.toMatch(/<img/i)
  })

  it("renders a generic tool call with its tool name", () => {
    const html = render(
      assistant([
        {
          type: "tool-explainErrorCode",
          toolCallId: "call-1",
          state: "output-available",
          input: { code: "E0382" },
          output: { found: true, code: "E0382" },
        } as Part,
      ]),
    )
    expect(html).toContain("explainErrorCode")
  })

  it("shows review tools as friendly lines", () => {
    const part = (type: string, input: Record<string, unknown>, output: Record<string, unknown>) =>
      ({ type, toolCallId: `call-${type}`, state: "output-available", input, output }) as Part
    expect(render(assistant([part("tool-startReview", {}, { concepts: [], message: "Nothing is due for review." })]))).toContain(
      "Nothing is due for review",
    )
    const two = { concepts: [{ conceptId: "a", title: "A", moduleId: "m", mastery: 40 }, { conceptId: "b", title: "B", moduleId: "m", mastery: 60 }] }
    expect(render(assistant([part("tool-startReview", {}, two)]))).toContain("Review set · 2 concepts")
    const input = { conceptId: "slices", correct: true }
    expect(render(assistant([part("tool-recordReview", input, { counted: true, mastery: 72 })]))).toContain(
      "Review recorded · slices at 72%",
    )
    expect(render(assistant([part("tool-recordReview", input, { counted: false, mastery: 72 })]))).toContain(
      "Already reviewed today · slices at 72%",
    )
    expect(render(assistant([part("tool-recordReview", input, { error: "That concept's module isn't unlocked yet." })]))).toContain(
      "Couldn&#x27;t record the review",
    )
  })

  it("shows a code review as a friendly line, without the pasted code", () => {
    const part = (input: Record<string, unknown>, output: Record<string, unknown>) =>
      ({ type: "tool-recordCodeReview", toolCallId: "call-cr", state: "output-available", input, output }) as Part
    const html = render(assistant([part({ code: "fn hidden_marker() {}" }, { clones: 0, unwraps: 1, lines: 42 })]))
    expect(html).toContain("Reviewed 42 lines · 0 clones · 1 unwrap")
    expect(html).not.toContain("hidden_marker")
    expect(render(assistant([part({ code: "x" }, { clones: 1, unwraps: 2, lines: 1 })]))).toContain(
      "Reviewed 1 line · 1 clone · 2 unwraps",
    )
    expect(render(assistant([part({ code: "x" }, { error: "Exercise not found." })]))).toContain(
      "Couldn&#x27;t review the code",
    )
  })

  it("shows a recordResult award as a friendly XP line", () => {
    const part = (output: Record<string, unknown>) =>
      ({
        type: "tool-recordResult",
        toolCallId: "call-xp",
        state: "output-available",
        input: { kind: "exercise", passed: true, firstTry: true, exerciseId: "e1", evidence: "5/5", solutionShown: false },
        output,
      }) as Part
    const streak = { current: 1, best: 1, freezes: 0, usedFreezeOn: [] }
    const level = { level: 1, name: "Rookie Crab", floor: 0, next: 100 }
    const won = { awarded: true, xp: 35, kind: "exercise", firstTry: true, finalHintUsed: false, total: 35, level, streak }
    expect(render(assistant([part(won)]))).toContain("+35 XP · exercise passed first try")
    const none = { awarded: false, xp: 0, reason: "No passing cargo output pasted since this exercise was created." }
    expect(render(assistant([part(none)]))).toContain(
      "No XP: No passing cargo output pasted since this exercise was created.",
    )
  })

  it("shows an unanswered (orphaned) plan neutrally, not as the learner's request", () => {
    const html = render(
      assistant([planPart({ state: "output-denied", approval: { id: "ap-1", approved: false, reason: UNANSWERED } })]),
    )
    expect(html).toContain("Plan not accepted yet")
    expect(html).not.toMatch(/asked for changes/i)
  })

  it("shows an approved plan that was interrupted as not saved", () => {
    const html = render(
      assistant([planPart({ state: "output-denied", approval: { id: "ap-1", approved: false, reason: NOT_RUN } })]),
    )
    expect(html).toMatch(/not saved/i)
    expect(html).not.toMatch(/asked for changes/i)
  })

  it("shows a plan whose save failed, with the reason", () => {
    const html = render(
      assistant([
        planPart({
          state: "output-error",
          approval: { id: "ap-1", approved: true },
          errorText: "database is locked",
        }),
      ]),
    )
    expect(html).toContain("Couldn&#x27;t save the plan")
    expect(html).toContain("database is locked")
    expect(html).not.toContain("Approve plan")
  })

  it("does not show an approved plan that came back unsaved as a clean approval", () => {
    const html = render(
      assistant([
        planPart({
          state: "output-available",
          approval: { id: "ap-1", approved: true },
          output: { saved: false, violations: ["module 2 is missing"] },
        }),
      ]),
    )
    expect(html).toMatch(/not saved/i)
    expect(html).not.toContain("✓")
  })
})

describe("exercise card", () => {
  const exercisePart = (verification: "verified" | "unverified") =>
    ({
      type: "tool-createExercise",
      toolCallId: "call-ex",
      state: "output-available",
      input: {
        slug: "ownership-moves",
        title: "Moves",
        kind: "implement",
        readme: "# Moves\n\nMake `add` work. <img src=x onerror=alert(1)>",
        starter: "",
        tests: "",
        hints: ["Use SECRET-HINT-1", "Try SECRET-HINT-2", "Nearly SECRET-HINT-3"],
        solution: "[hidden]",
      },
      output: {
        saved: true,
        id: "ex1",
        number: 4,
        dir: "04-ownership-moves",
        title: "Moves",
        kind: "implement",
        verification,
        files: ["Cargo.toml", "README.md", "src/lib.rs", "tests/check.rs"],
      },
    }) as Part

  it("shows the title, kind, verification, README, download link, copy button and next step", () => {
    const html = render(assistant([exercisePart("verified")]))
    expect(html).toContain("Moves")
    expect(html).toContain("implement")
    expect(html).toContain("Verified on the Rust Playground")
    expect(html).toContain("Make <code>add</code> work.")
    expect(html).not.toContain("<img")
    expect(html).toContain('href="/api/rustly/exercises/ex1/download"')
    expect(html).toContain("Download zip")
    expect(html).toContain("Copy command")
    expect(html).toContain("Run <code>cargo test</code> and paste the output here.")
  })

  it("drops the README's leading H1 when it repeats the title", () => {
    const html = render(assistant([exercisePart("verified")]))
    expect(html.match(/>Moves</g)).toHaveLength(1)
  })

  it("says when the Playground could not check it", () => {
    expect(render(assistant([exercisePart("unverified")]))).toContain("Not verified (Playground unavailable)")
  })

  it("never shows the solution placeholder or hints", () => {
    const html = render(assistant([exercisePart("verified")]))
    expect(html).not.toContain("[hidden]")
    expect(html).not.toContain("SECRET-HINT")
  })

  it("never shows hints on a tool call still being written or fixed", () => {
    const part = { ...(exercisePart("verified") as object), state: "input-available", output: undefined } as Part
    expect(render(assistant([part]))).not.toContain("SECRET-HINT")
  })
})

describe("hint card", () => {
  const hintPart = (extra: Record<string, unknown>) =>
    ({ type: "tool-revealHint", toolCallId: "call-hint", input: { exerciseId: "ex1", level: 2 }, ...extra }) as Part

  it("shows the revealed hint as Hint N of 3", () => {
    const html = render(
      assistant([hintPart({ state: "output-available", output: { level: 2, text: "Try a + b", finalHint: false } })]),
    )
    expect(html).toContain("Hint 2 of 3")
    expect(html).toContain("Try a + b")
  })

  it("asks before the last hint, with both actions and the XP cost", () => {
    const html = render(assistant([hintPart({ state: "approval-requested", approval: { id: "ap-h" } })]))
    expect(html).toContain("The last hint costs half this exercise&#x27;s XP.")
    expect(html).toContain("Show the last hint")
    expect(html).toContain("Not yet")
  })

  it("shows the last hint once approved and run", () => {
    const html = render(
      assistant([
        hintPart({
          state: "output-available",
          approval: { id: "ap-h", approved: true },
          output: { level: 3, text: "a + b", finalHint: true },
        }),
      ]),
    )
    expect(html).toContain("Hint 3 of 3")
    expect(html).toContain("a + b")
    expect(html).not.toContain("Show the last hint")
  })

  it("says the last hint stayed hidden when declined", () => {
    const html = render(
      assistant([hintPart({ state: "output-denied", approval: { id: "ap-h", approved: false } })]),
    )
    expect(html).toContain("Kept the last hint hidden")
    expect(html).not.toContain("a + b")
  })

  it("says the last hint wasn't shown when an approved reveal was interrupted", () => {
    const html = render(
      assistant([hintPart({ state: "output-denied", approval: { id: "ap-h", approved: false, reason: NOT_RUN } })]),
    )
    expect(html).toContain("The last hint wasn&#x27;t shown; ask again.")
    expect(html).not.toContain("Kept the last hint hidden")
  })

  it.each(["input-streaming", "input-available"])("shows a busy line while the hint call is %s", (state) => {
    const html = render(assistant([hintPart({ state })]))
    expect(html).toContain("Getting a hint…")
  })

  it("shows one card when two calls returned the same hint", () => {
    const same = hintPart({ state: "output-available", output: { level: 2, text: "Try a + b", finalHint: false } })
    const html = render(assistant([same, { ...same, toolCallId: "call-hint-2" } as Part]))
    expect(html.match(/Hint 2 of 3<\/span>/g)).toHaveLength(1)
  })

  it("shows the error and done outcomes as one line", () => {
    expect(render(assistant([hintPart({ state: "output-available", output: { done: true } })]))).toContain(
      "All three hints are already out",
    )
    expect(render(assistant([hintPart({ state: "output-available", output: { error: "No such exercise" } })]))).toContain(
      "No such exercise",
    )
  })
})

describe("chat messages (pen.dev TmkmL)", () => {
  const e0382: CargoResult = {
    kind: "build",
    status: "compile_error",
    tests: [],
    passed: 0,
    failed: 0,
    diagnostics: [
      { level: "error", code: "E0382", message: "borrow of moved value: `s1`", file: "src/lib.rs", line: 14, snippet: "" },
    ],
    truncated: false,
  }

  it("labels the tutor with TUTOR and the square mascot glyph", () => {
    const html = render(assistant([{ type: "text", text: "Hello" }]))
    expect(html).toMatch(/class="r-msg-label"[^>]*>Tutor</)
    expect(html).toContain('class="r-avatar"')
    expect(html).not.toContain("<svg")
  })

  it("puts the learner's message in a bordered card labelled YOU", () => {
    const html = render({ id: "u1", role: "user", parts: [{ type: "text", text: "2 failing" }] })
    expect(html).toMatch(/class="[^"]*r-user-msg[^"]*"[^>]*>[^]*class="r-msg-label"[^>]*>You<[^]*2 failing/)
  })

  it("shows an E-code error card: the code, the message, where, and explain", () => {
    const html = renderToStaticMarkup(
      <MessageView
        message={assistant([{ type: "data-cargo", id: "c1", data: e0382 }])}
        modules={modules}
        busy={false}
        onApproval={() => {}}
        onExplain={() => {}}
      />,
    )
    expect(html).toMatch(/class="r-toolrow-badge"[^>]*>E0382</)
    expect(html).toContain("borrow of moved value")
    expect(html).not.toContain("`s1`")
    expect(html).toContain("src/lib.rs:14")
    expect(html).toContain('data-tone="error"')
    expect(html).toMatch(/<button[^>]*>explain<\/button>/)
  })

  it("explain sends exactly Explain <code>", () => {
    const sent: string[] = []
    const tree = CargoCard({ result: e0382, onExplain: (code) => sent.push(explainMessage(code)) })
    const button = findButtons(tree).find((b) => b.props.children === "explain")
    button?.props.onClick?.()
    expect(sent).toEqual(["Explain E0382"])
  })

  it("disables explain while the tutor is busy or a card is pending", () => {
    const html = renderToStaticMarkup(
      <MessageView
        message={assistant([{ type: "data-cargo", id: "c1", data: e0382 }])}
        modules={modules}
        busy={false}
        onApproval={() => {}}
        onExplain={() => {}}
        explainDisabled
      />,
    )
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>explain<\/button>/)
  })

  it("gives a code block a header with its language and a copy action", () => {
    const html = renderToStaticMarkup(<TutorResponse text={"```rust\nlet s1 = 1;\n```"} />)
    expect(html).toMatch(/class="r-code-head"[^>]*>[^]*rust[^]*>copy</)
  })
})

type ButtonProps = { children?: ReactNode; onClick?: () => void }
/** The buttons in an element tree, expanding hook-free components. */
function findButtons(node: ReactNode): ReactElement<ButtonProps>[] {
  if (Array.isArray(node)) return node.flatMap(findButtons)
  if (!isValidElement<ButtonProps>(node)) return []
  if (node.type === "button") return [node]
  if (typeof node.type === "function") return findButtons((node.type as (p: unknown) => ReactNode)(node.props))
  return findButtons(node.props.children)
}
