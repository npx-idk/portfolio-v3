export const PLAYGROUND_URL = "https://play.rust-lang.org/execute"
const TIMEOUT_MS = 20_000
const MAX_OUTPUT = 2_000

export type PlaygroundResult = { status: "verified" | "failed" | "unverified"; output?: string }

/**
 * One crate the Playground can test: the solution, then the integration tests
 * as a `#[cfg(test)]` module (their `use exercise::...;` lines become
 * `use super::*;`).
 */
export function playgroundCode(solution: string, tests: string): string {
  const body = tests
    .split("\n")
    .filter((line) => !/^\s*use\s+exercise::.*;\s*$/.test(line))
    .join("\n")
  return `${solution}\n#[cfg(test)]\nmod check {\n    use super::*;\n${body}\n}\n`
}

function cap(text: string): string {
  return text.length <= MAX_OUTPUT ? text : `${text.slice(0, MAX_OUTPUT - 1)}…`
}

/**
 * Runs the exercise's tests against its solution on the Rust Playground.
 * "unverified" when the Playground can't be reached (network error, 20 s
 * timeout, 5xx); "failed" when it ran and the tests didn't pass, or it
 * refused the request (4xx).
 */
export async function verifySolution(
  solution: string,
  tests: string,
  fetchImpl: typeof fetch = fetch,
): Promise<PlaygroundResult> {
  let data: { success?: unknown; stdout?: unknown; stderr?: unknown }
  // A timer rather than AbortSignal.timeout, so tests can fake the clock.
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const res = await fetchImpl(PLAYGROUND_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        channel: "stable",
        mode: "debug",
        edition: "2021",
        crateType: "lib",
        tests: true,
        code: playgroundCode(solution, tests),
        backtrace: false,
      }),
      signal: controller.signal,
    })
    // A 4xx is about the request (e.g. code too long): the model can fix it.
    if (res.status >= 400 && res.status < 500) {
      const text = await res.text().catch(() => "")
      return { status: "failed", output: cap(`The Playground refused the code (HTTP ${res.status}): ${text.slice(0, 500)}`) }
    }
    if (!res.ok) return { status: "unverified" }
    data = await res.json()
  } catch {
    return { status: "unverified" }
  } finally {
    clearTimeout(timer)
  }
  const stdout = typeof data.stdout === "string" ? data.stdout : ""
  const stderr = typeof data.stderr === "string" ? data.stderr : ""
  if (data.success === true && /test result: ok/.test(stdout)) return { status: "verified" }
  return { status: "failed", output: cap([stdout, stderr].filter(Boolean).join("\n")) }
}
