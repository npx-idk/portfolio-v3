import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import type { CargoResult } from "@/lib/rustly/cargo-output"
import type { TutorUIMessage } from "@/lib/rustly/tutor/agent"
import MessageView, { TutorResponse } from "./MessageView"

function assistant(parts: TutorUIMessage["parts"]): TutorUIMessage {
  return { id: "a1", role: "assistant", parts }
}

function render(message: TutorUIMessage): string {
  return renderToStaticMarkup(<MessageView message={message} modules={[]} busy={false} onApproval={() => {}} />)
}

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
})
