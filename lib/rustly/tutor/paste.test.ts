import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { parseCargoOutput } from "../cargo-output"
import { compactResult, pasteForModel, splitPaste } from "./paste"

const moveError = readFileSync(join(__dirname, "..", "__fixtures__", "move-error.txt"), "utf8")
const testsMixed = readFileSync(join(__dirname, "..", "__fixtures__", "tests-mixed.txt"), "utf8")

describe("splitPaste", () => {
  it("finds the prompt input's fenced paste and keeps the learner's words apart", () => {
    const text = `why does this fail?\n\n\`\`\`text\n${moveError.trimEnd()}\n\`\`\``
    const paste = splitPaste(text)
    expect(paste?.prose).toBe("why does this fail?")
    expect(paste?.output).toBe(moveError.trimEnd())
  })

  it("handles a longer fence around output that contains backticks", () => {
    const text = `\`\`\`\`text\n${moveError.trimEnd()}\n\`\`\`\``
    expect(splitPaste(text)?.output).toBe(moveError.trimEnd())
  })

  it("leaves fenced code that is not output alone", () => {
    expect(splitPaste("look:\n\n```rust\nfn main() {}\n```")).toBeNull()
  })

  it("takes the whole message when unfenced output is pasted", () => {
    expect(splitPaste(moveError)).toEqual({ prose: "", output: moveError })
  })

  it("returns null for a plain question", () => {
    expect(splitPaste("what is a trait?")).toBeNull()
  })
})

describe("compactResult", () => {
  it("keeps at most 5 diagnostics and only failing tests", () => {
    const many = Array.from(
      { length: 8 },
      (_, i) => `warning: unused variable: \`x${i}\`\n --> src/main.rs:${i + 1}:9\n`,
    ).join("\n")
    expect(compactResult(parseCargoOutput(many)).diagnostics).toHaveLength(5)
    const tests = compactResult(parseCargoOutput(testsMixed)).tests
    expect(tests.length).toBeGreaterThan(0)
    expect(tests.every((t) => !t.ok)).toBe(true)
  })
})

describe("pasteForModel", () => {
  it("gives the parse and a head + tail excerpt with the summary, not the whole paste", () => {
    const noise = "   Compiling noise v0.1.0\n".repeat(12_000) // ~300 KB
    const output = `${noise}test result: FAILED. 3 passed; 1 failed; 0 ignored; 0 measured; 0 filtered out`
    expect(output.length).toBeGreaterThan(300_000)
    const text = pasteForModel({ prose: "help", output })
    expect(text.length).toBeLessThan(12_000)
    expect(text).toContain("test result: FAILED. 3 passed; 1 failed")
    expect(text).toContain('"passed":3')
    expect(text).toContain('"failed":1')
    expect(text.startsWith("help")).toBe(true)
  })
})
