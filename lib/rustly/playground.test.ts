import { describe, expect, it, vi } from "vitest"
import { PLAYGROUND_URL, playgroundCode, verifySolution } from "./playground"

const solution = "pub fn add(a: i32, b: i32) -> i32 {\n    a + b\n}\n"
const tests = "use exercise::*;\nuse exercise::add;\n\n#[test]\nfn adds() {\n    assert_eq!(add(2, 2), 4);\n}\n"

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
}

describe("playgroundCode", () => {
  it("strips `use exercise::...;` lines and wraps the tests in a cfg(test) module", () => {
    const code = playgroundCode(solution, tests)
    expect(code).not.toContain("use exercise::")
    expect(code).toBe(
      solution +
        "\n#[cfg(test)]\nmod check {\n    use super::*;\n" +
        "\n#[test]\nfn adds() {\n    assert_eq!(add(2, 2), 4);\n}\n" +
        "\n}\n",
    )
  })

  it("keeps other use lines", () => {
    const code = playgroundCode(solution, "use std::collections::HashMap;\nuse exercise::{add};\n#[test]\nfn t() {}\n")
    expect(code).toContain("use std::collections::HashMap;")
    expect(code).not.toContain("use exercise::{add};")
  })
})

describe("verifySolution", () => {
  it("posts the wrapped code to the Playground and is verified when the tests pass", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ success: true, stdout: "running 1 test\ntest check::adds ... ok\n\ntest result: ok. 1 passed", stderr: "" }),
    )
    const result = await verifySolution(solution, tests, fetchImpl as unknown as typeof fetch)
    expect(result.status).toBe("verified")
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe(PLAYGROUND_URL)
    expect(url).toBe("https://play.rust-lang.org/execute")
    expect(init.method).toBe("POST")
    expect(JSON.parse(init.body as string)).toEqual({
      channel: "stable",
      mode: "debug",
      edition: "2021",
      crateType: "lib",
      tests: true,
      code: playgroundCode(solution, tests),
      backtrace: false,
    })
    expect(init.signal).toBeInstanceOf(AbortSignal)
  })

  it("is failed with the output when it ran but did not pass", async () => {
    const fetchImpl = async () =>
      jsonResponse({
        success: false,
        stdout: "test check::adds ... FAILED\n\ntest result: FAILED. 0 passed; 1 failed",
        stderr: "error: test failed",
      })
    const result = await verifySolution(solution, tests, fetchImpl as unknown as typeof fetch)
    expect(result.status).toBe("failed")
    expect(result.output).toContain("FAILED")
    expect(result.output).toContain("error: test failed")
  })

  it("is failed when it compiled with errors", async () => {
    const fetchImpl = async () =>
      jsonResponse({ success: false, stdout: "", stderr: "error[E0308]: mismatched types" })
    const result = await verifySolution(solution, tests, fetchImpl as unknown as typeof fetch)
    expect(result).toMatchObject({ status: "failed" })
    expect(result.output).toContain("E0308")
  })

  it("caps the output at 2,000 characters", async () => {
    const fetchImpl = async () => jsonResponse({ success: false, stdout: "", stderr: "x".repeat(5000) })
    const result = await verifySolution(solution, tests, fetchImpl as unknown as typeof fetch)
    expect(result.output!.length).toBeLessThanOrEqual(2000)
  })

  it("is unverified when the network call throws", async () => {
    const fetchImpl = async () => {
      throw new TypeError("fetch failed")
    }
    expect((await verifySolution(solution, tests, fetchImpl as unknown as typeof fetch)).status).toBe("unverified")
  })

  it("is unverified on a timeout (the abort signal fires)", async () => {
    vi.useFakeTimers()
    try {
      const fetchImpl = (_url: string, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal!.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")))
        })
      const pending = verifySolution(solution, tests, fetchImpl as unknown as typeof fetch)
      await vi.advanceTimersByTimeAsync(20_000)
      expect((await pending).status).toBe("unverified")
    } finally {
      vi.useRealTimers()
    }
  })

  it("is failed with the status and a short body on a 4xx, so the model fixes the exercise", async () => {
    const fetchImpl = async () => new Response("code too long " + "y".repeat(5000), { status: 413 })
    const result = await verifySolution(solution, tests, fetchImpl as unknown as typeof fetch)
    expect(result.status).toBe("failed")
    expect(result.output).toContain("413")
    expect(result.output).toContain("code too long")
    expect(result.output!.length).toBeLessThanOrEqual(2000)
  })

  it("is unverified on a 503", async () => {
    const fetchImpl = async () => new Response("busy", { status: 503 })
    expect((await verifySolution(solution, tests, fetchImpl as unknown as typeof fetch)).status).toBe("unverified")
  })
})
