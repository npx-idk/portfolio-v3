import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import type { ChatStatus } from "ai"
import TutorPrompt, { fenced } from "./TutorPrompt"

function render(status: ChatStatus, disabled: boolean, placeholder = "Ask a question, or paste cargo output") {
  return renderToStaticMarkup(
    <TutorPrompt
      disabled={disabled}
      status={status}
      placeholder={placeholder}
      onSend={() => {}}
      onStop={() => {}}
      onTyping={() => {}}
    />,
  )
}

describe("TutorPrompt", () => {
  it("offers a disabled Send button while the box is empty", () => {
    const html = render("ready", false)
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*aria-label="Send"|<button[^>]*aria-label="Send"[^>]*disabled=""/)
    expect(html).toContain('placeholder="Ask a question, or paste cargo output"')
  })

  it("locks the box and offers Stop while the tutor replies", () => {
    const html = render("streaming", true, "The tutor is replying…")
    expect(html).toMatch(/<textarea[^>]*disabled=""/)
    expect(html).toContain('placeholder="The tutor is replying…"')
    const stop = /<button[^>]*aria-label="Stop the reply"[^>]*>/.exec(html)?.[0]
    expect(stop).toBeDefined()
    expect(stop).not.toContain('disabled=""')
    expect(stop).toContain('type="button"')
  })

  it("shows a stop icon, not a spinner, while the reply is being requested", () => {
    const html = render("submitted", true, "The tutor is replying…")
    expect(html).toContain('aria-label="Stop the reply"')
    expect(html).not.toContain("animate-spin")
  })

  it("fences pasted output with a fence longer than any backtick run inside it", () => {
    expect(fenced("a ``` b\n")).toBe("````text\na ``` b\n````")
  })
})

describe("TutorPrompt design (pen.dev TmkmL)", () => {
  it("shows the design's hint line and a send ↵ action", () => {
    const html = render("ready", false, "ask the tutor, or paste cargo test output…")
    expect(html).toContain('placeholder="ask the tutor, or paste cargo test output…"')
    expect(html).toContain("↵ send · ⇧↵ new line · output is parsed as an attempt")
    expect(html).toMatch(/aria-label="Send"[^>]*>[^]*send ↵/)
  })
})
