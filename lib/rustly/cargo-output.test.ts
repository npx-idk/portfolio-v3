import { readFileSync } from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { parseCargoOutput } from "./cargo-output"

const fx = (name: string) => readFileSync(path.join(__dirname, "__fixtures__", name), "utf8")

describe("parseCargoOutput", () => {
  it("reads a compile error with code, file and line", () => {
    const r = parseCargoOutput(fx("move-error.txt"))
    expect(r.status).toBe("compile_error")
    expect(r.diagnostics).toHaveLength(1)
    expect(r.diagnostics[0]).toMatchObject({ level: "error", code: "E0382", file: "src/main.rs", line: 5 })
    expect(r.diagnostics[0].message).toContain("borrow of moved value")
    expect(r.diagnostics[0].snippet).toContain("value moved here")
    expect(r.truncated).toBe(false)
  })

  it("reads mixed test results", () => {
    const r = parseCargoOutput(fx("tests-mixed.txt"))
    expect(r.kind).toBe("test")
    expect(r.status).toBe("fail")
    expect(r.passed).toBe(2)
    expect(r.failed).toBe(1)
    expect(r.tests).toContainEqual({ name: "tests::multiplies", ok: false })
    expect(r.tests).toContainEqual({ name: "tests::adds", ok: true })
  })

  it("reads passing tests", () => {
    const r = parseCargoOutput(fx("tests-pass.txt"))
    expect(r.kind).toBe("test")
    expect(r.status).toBe("pass")
    expect(r.failed).toBe(0)
    expect(r.passed).toBe(2)
  })

  it("treats a warning-only build as not a compile error", () => {
    const r = parseCargoOutput(fx("warning-only.txt"))
    expect(r.status).not.toBe("compile_error")
    expect(r.diagnostics).toHaveLength(1)
    expect(r.diagnostics[0]).toMatchObject({ level: "warning", file: "src/main.rs", line: 2 })
  })

  it("gives the same result with ANSI codes and CRLF", () => {
    expect(parseCargoOutput(fx("ansi.txt"))).toEqual(parseCargoOutput(fx("move-error.txt")))
  })

  it("spots a missing toolchain", () => {
    expect(parseCargoOutput(fx("toolchain.txt")).kind).toBe("toolchain")
    expect(parseCargoOutput(fx("linker.txt")).kind).toBe("toolchain")
  })

  it("caps huge input but keeps the first error and the summary", () => {
    const filler = "a".repeat(79) + "\n"
    const text = fx("move-error.txt") + filler.repeat(3700) + fx("tests-mixed.txt")
    expect(text.length).toBeGreaterThan(290_000)
    const big = text
    const r = parseCargoOutput(big)
    expect(r.truncated).toBe(true)
    expect(r.diagnostics[0].code).toBe("E0382")
    expect(r.failed).toBe(1)
    expect(r.passed).toBe(2)
  })

  it("reports a panicking run as a failure", () => {
    const r = parseCargoOutput(fx("run-panic.txt"))
    expect(r.kind).toBe("run")
    expect(r.status).toBe("fail")
    expect(r.diagnostics).toHaveLength(0)
  })

  it("does not read a program's own error: line as a compiler diagnostic", () => {
    const r = parseCargoOutput(fx("run-program-error.txt"))
    expect(r.kind).toBe("run")
    expect(r.diagnostics).toHaveLength(0)
    expect(r.status).not.toBe("compile_error")
  })

  it("returns unknown for empty or unrelated text", () => {
    const r = parseCargoOutput("hello there")
    expect(r.kind).toBe("unknown")
    expect(r.status).toBe("unknown")
  })
})
