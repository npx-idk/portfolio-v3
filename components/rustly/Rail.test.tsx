import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import Rail, { closeFirst, NoteCount, NoteRow, PhoneRail, type RailData } from "./Rail"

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
const add = async () => ({ ok: true as const, id: "n9" })
const update = async () => ({ ok: true as const })

describe("Rail current lesson", () => {
  it("on the lesson's own module page: a Start this lesson button, not a link to the same page", () => {
    const html = renderToStaticMarkup(
      <Rail mascot="idle" data={data} deleteNote={noop} addNote={add} updateNote={update} moduleId="getting-started" onStartLesson={() => {}} />,
    )
    expect(html).toContain("Hello, Cargo")
    expect(html).toContain("Start this lesson")
    expect(html).not.toContain('href="/rustly/learn/getting-started"')
  })
  it("on another module page: a link to the lesson's module", () => {
    const html = renderToStaticMarkup(
      <Rail mascot="idle" data={data} deleteNote={noop} addNote={add} updateNote={update} moduleId="ownership-borrowing" onStartLesson={() => {}} />,
    )
    expect(html).toContain('href="/rustly/learn/getting-started"')
    expect(html).not.toContain("Start this lesson")
  })
  it("disables the button while the tutor is busy", () => {
    const html = renderToStaticMarkup(
      <Rail mascot="idle" data={data} deleteNote={noop} addNote={add} updateNote={update} moduleId="getting-started" onStartLesson={() => {}} startDisabled />,
    )
    expect(html).toMatch(/<button[^>]*disabled[^>]*>Start this lesson/)
  })
})

describe("Rail XP", () => {
  it("shows the level name and an XP meter", () => {
    const html = renderToStaticMarkup(
      <Rail mascot="idle" data={data} deleteNote={noop} addNote={add} updateNote={update} moduleId="getting-started" onStartLesson={() => {}} />,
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
        deleteNote={noop} addNote={add} updateNote={update}
        moduleId="ownership-borrowing"
        onStartLesson={() => {}}
        onStartReview={() => {}}
      />,
    )
    expect(due).toContain("Start a review")
    const none = renderToStaticMarkup(
      <Rail mascot="idle" data={data} deleteNote={noop} addNote={add} updateNote={update} moduleId="getting-started" onStartLesson={() => {}} onStartReview={() => {}} />,
    )
    expect(none).not.toContain("Start a review")
  })
  it("disables it while the tutor is busy", () => {
    const html = renderToStaticMarkup(
      <Rail
        mascot="idle"
        data={{ ...data, reviewDue: true }}
        deleteNote={noop} addNote={add} updateNote={update}
        moduleId="getting-started"
        onStartLesson={() => {}}
        onStartReview={() => {}}
        startDisabled
      />,
    )
    expect(html).toMatch(/<button[^>]*disabled[^>]*>Start a review/)
  })
})

describe("Rail notes", () => {
  const notes = [
    { id: "n1", text: "confuses &str and String" },
    { id: "n2", text: "prefers small examples" },
  ]
  const render = (extra: Partial<RailData> = {}) =>
    renderToStaticMarkup(
      <Rail
        mascot="idle"
        data={{ ...data, notes, ...extra }}
        deleteNote={noop}
        addNote={add}
        updateNote={update}
        moduleId="getting-started"
        onStartLesson={() => {}}
      />,
    )

  it("has an Add a note input limited to 280 characters", () => {
    const html = render()
    expect(html).toMatch(/<input[^>]*aria-label="Add a note"/)
    expect(html).toMatch(/<input[^>]*aria-label="Add a note"[^>]*maxLength="280"|maxLength="280"[^>]*aria-label="Add a note"/)
    expect(html).toContain('placeholder="Add a note"')
  })

  it("shows the add input even with no notes yet", () => {
    expect(render({ notes: [] })).toContain('aria-label="Add a note"')
  })

  it("gives each note an Edit and a Delete button", () => {
    const html = render()
    expect(html).toContain('aria-label="Edit note: confuses &amp;str and String"')
    expect(html).toContain('aria-label="Edit note: prefers small examples"')
    expect(html).toContain('aria-label="Delete note: prefers small examples"')
    expect(html.match(/>Edit</g)).toHaveLength(2)
  })

  it("a note being edited is an input with Save and Cancel, and shows its error inline", () => {
    const html = renderToStaticMarkup(
      <ul>
        <NoteRow
          note={notes[0]}
          editing
          draft="confuses &str and String!"
          error="Note is longer than 280 characters."
          saving={false}
          onEdit={() => {}}
          onDraft={() => {}}
          onSave={() => {}}
          onCancel={() => {}}
          onDelete={() => {}}
        />
      </ul>,
    )
    expect(html).toMatch(/<input[^>]*aria-label="Edit note"/)
    expect(html).toContain('value="confuses &amp;str and String!"')
    expect(html).toContain(">Save<")
    expect(html).toContain(">Cancel<")
    expect(html).not.toContain(">Edit<")
    expect(html).toMatch(/role="alert"[^>]*>Note is longer than 280 characters\.</)
  })

  it("shows a live count only once the text is over 240 characters", () => {
    expect(renderToStaticMarkup(<NoteCount text={"x".repeat(240)} />)).toBe("")
    expect(renderToStaticMarkup(<NoteCount text={"x".repeat(241)} />)).toContain("241 / 280")
  })
})

describe("PhoneRail", () => {
  it("is a collapsed disclosure labelled Lesson, review and notes, holding the buttons and notes, no big mascot", () => {
    const html = renderToStaticMarkup(
      <PhoneRail
        mascot="idle"
        data={{ ...data, reviewDue: true, notes: [{ id: "n1", text: "a note" }] }}
        deleteNote={noop}
        addNote={add}
        updateNote={update}
        moduleId="getting-started"
        onStartLesson={() => {}}
        onStartReview={() => {}}
      />,
    )
    expect(html).toMatch(/^<details(?![^>]*\bopen\b)[^>]*>/)
    expect(html).toMatch(/<summary[^>]*>Lesson, review and notes<\/summary>/)
    const inside = html.slice(html.indexOf("</summary>"), html.lastIndexOf("</details>"))
    expect(inside).toContain("Start this lesson")
    expect(inside).toContain("Start a review")
    expect(inside).toContain('aria-label="Add a note"')
    expect(inside).toContain("a note")
    expect(inside).not.toContain('data-state="idle"')
    expect(inside).not.toContain("<svg")
  })
})

describe("PhoneRail closes after Start (fix 12)", () => {
  it("closeFirst closes the disclosure, then runs the action", () => {
    const details = { open: true }
    const calls: boolean[] = []
    const run = closeFirst(() => (details.open = false), () => calls.push(details.open))
    run()
    expect(details.open).toBe(false)
    expect(calls).toEqual([false])
  })

  it("closeFirst keeps a missing action missing", () => {
    expect(closeFirst(() => {}, undefined)).toBeUndefined()
  })

  it("PhoneRail still offers both buttons", () => {
    const html = renderToStaticMarkup(
      <PhoneRail
        mascot="idle"
        data={{ ...data, reviewDue: true }}
        deleteNote={noop} addNote={add} updateNote={update}
        moduleId="getting-started"
        onStartLesson={() => {}}
        onStartReview={() => {}}
      />,
    )
    expect(html).toContain("<details")
    expect(html).toContain("Start this lesson")
    expect(html).toContain("Start a review")
  })
})
