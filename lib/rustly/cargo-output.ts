export type Diagnostic = {
  level: "error" | "warning"
  code: string | null
  message: string
  file: string | null
  line: number | null
  snippet: string
}

export type CargoResult = {
  kind: "test" | "build" | "run" | "toolchain" | "unknown"
  status: "pass" | "fail" | "compile_error" | "unknown"
  tests: { name: string; ok: boolean }[]
  passed: number
  failed: number
  diagnostics: Diagnostic[]
  truncated: boolean
}

const MAX_CHARS = 40_000
const HEAD_CHARS = 30_000
const TAIL_CHARS = 10_000

/**
 * Keeps the first `head` and last `tail` characters of a long text, joined by
 * a newline, so both the first errors and the closing summary survive.
 */
export function capHeadTail(text: string, head = HEAD_CHARS, tail = TAIL_CHARS): string {
  if (text.length <= head + tail) return text
  return text.slice(0, head) + "\n" + text.slice(text.length - tail)
}

const ANSI = /\x1b\[[0-9;?]*[ -/]*[@-~]/g

const HEADER = /^(error|warning)(?:\[(E\d{4})\])?: (.+)$/
const LOCATION = /^\s*--> (.+?):(\d+):\d+\s*$/
const TOOLCHAIN = [
  /command not found: (cargo|rustc|rustup)/i,
  /(cargo|rustc|rustup): command not found/i,
  /'(cargo|rustc|rustup)' is not recognized/i,
  /error: linker `[^`]+` not found/,
  /could not find `Cargo\.toml`/,
  /no such command: `/,
]

function isSummaryHeader(message: string): boolean {
  return (
    /^could not compile/.test(message) ||
    /^aborting due to/.test(message) ||
    /^test failed, to rerun/.test(message) ||
    /^`[^`]+` \(.*\) generated \d+ warnings?/.test(message) ||
    /^\d+ warnings? emitted/.test(message)
  )
}

export function parseCargoOutput(input: string): CargoResult {
  let text = input.replace(/\r\n/g, "\n").replace(/\r/g, "\n").replace(ANSI, "")
  let truncated = false
  if (text.length > MAX_CHARS) {
    truncated = true
    text = capHeadTail(text)
  }
  const allLines = text.split("\n")
  // Anything after the program starts running (or tests start) is the program's
  // own output, not compiler output, so it never counts as a diagnostic.
  const cut = allLines.findIndex((l) => /^\s*Running `/.test(l) || /^running \d+ tests?\b/.test(l))
  const lines = cut === -1 ? allLines : allLines.slice(0, cut)
  const programLines = cut === -1 ? [] : allLines.slice(cut)

  const diagnostics: Diagnostic[] = []
  let current: { d: Diagnostic; body: string[] } | null = null
  const close = () => {
    if (current) {
      current.d.snippet = current.body.join("\n").trim()
      diagnostics.push(current.d)
      current = null
    }
  }
  for (const line of lines) {
    const h = HEADER.exec(line)
    if (h) {
      close()
      if (!isSummaryHeader(h[3])) {
        current = {
          d: { level: h[1] as "error" | "warning", code: h[2] ?? null, message: h[3], file: null, line: null, snippet: "" },
          body: [],
        }
      }
      continue
    }
    if (!current) continue
    if (line.startsWith("For more information about this error")) {
      close()
      continue
    }
    const loc = LOCATION.exec(line)
    if (loc && current.d.file === null) {
      current.d.file = loc[1]
      current.d.line = Number(loc[2])
    }
    current.body.push(line)
  }
  close()

  const tests: { name: string; ok: boolean }[] = []
  for (const line of allLines) {
    const t = /^test (\S+) \.\.\. (ok|FAILED)\b/.exec(line)
    if (t) tests.push({ name: t[1], ok: t[2] === "ok" })
  }
  let passed = 0
  let failed = 0
  let summaries = 0
  for (const line of allLines) {
    const s = /^test result: (?:ok|FAILED)\. (\d+) passed; (\d+) failed;/.exec(line)
    if (s) {
      summaries++
      passed += Number(s[1])
      failed += Number(s[2])
    }
  }
  if (summaries === 0) {
    passed = tests.filter((t) => t.ok).length
    failed = tests.filter((t) => !t.ok).length
  }

  const hasErrors = diagnostics.some((d) => d.level === "error") || lines.some((l) => /^error: could not compile/.test(l))
  const isToolchain = TOOLCHAIN.some((re) => re.test(text))
  const sawTests = summaries > 0 || tests.length > 0 || programLines.some((l) => /^running \d+ tests?/.test(l))

  let kind: CargoResult["kind"] = "unknown"
  if (isToolchain) kind = "toolchain"
  else if (sawTests) kind = "test"
  else if (programLines.some((l) => /^\s*Running `/.test(l))) kind = "run"
  else if (diagnostics.length > 0 || lines.some((l) => /^\s*(Compiling|Finished|Checking) /.test(l))) kind = "build"

  let status: CargoResult["status"] = "unknown"
  if (kind === "toolchain") status = "unknown"
  else if (hasErrors) status = "compile_error"
  else if (failed > 0 || allLines.some((l) => /^test result: FAILED/.test(l))) status = "fail"
  else if (kind === "run" && programLines.some((l) => /panicked at|process didn't exit successfully/.test(l))) status = "fail"
  else if (kind === "test" && (summaries > 0 || tests.length > 0)) status = "pass"
  else if (kind === "build" || kind === "run") status = lines.some((l) => /^\s*Finished /.test(l)) ? "pass" : "unknown"

  return { kind, status, tests, passed, failed, diagnostics, truncated }
}
