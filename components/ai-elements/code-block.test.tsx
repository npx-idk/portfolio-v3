import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { applyUnlessCancelled, CodeBlock, currentHighlight, highlightKey, type Highlight } from "./code-block"

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((r) => (resolve = r))
  return { promise, resolve }
}

const flush = () => new Promise((r) => setTimeout(r, 0))

describe("CodeBlock highlighting while code streams in", () => {
  it("never applies an older highlight that resolves after a newer one", async () => {
    const applied: string[] = []
    const older = deferred<string>()
    const newer = deferred<string>()

    // The effect for "fn ma" starts, then the code grows and React cleans it up.
    const cancelOlder = applyUnlessCancelled(older.promise, (v) => applied.push(v))
    cancelOlder()
    applyUnlessCancelled(newer.promise, (v) => applied.push(v))

    newer.resolve("fn main() {}")
    await flush()
    older.resolve("fn ma")
    await flush()

    expect(applied).toEqual(["fn main() {}"])
  })

  it("ignores a highlight made from different code", () => {
    const stale: Highlight = { key: highlightKey("fn ma", "rust", false), light: "<pre>old</pre>", dark: "" }
    expect(currentHighlight(stale, highlightKey("fn main() {}", "rust", false))).toBeNull()
    expect(currentHighlight(stale, highlightKey("fn ma", "rust", false))).toBe(stale)
    expect(currentHighlight(stale, highlightKey("fn ma", "text", false))).toBeNull()
  })

  it("keeps a failed highlight from throwing", async () => {
    const applied: unknown[] = []
    applyUnlessCancelled(Promise.reject(new Error("unknown language")), (v) => applied.push(v))
    await flush()
    expect(applied).toEqual([])
  })

  it("shows the current code as plain text before highlighting", () => {
    const html = renderToStaticMarkup(<CodeBlock code="let x = 1;" language="rust" />)
    expect(html).toContain("<code>let x = 1;</code>")
  })
})
