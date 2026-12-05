import { capHeadTail, parseCargoOutput, type CargoResult } from "../cargo-output"

/** Signs that a text is pasted compiler, test or program output. */
export const OUTPUT_PATTERNS = [
  /^\s*(error|warning)(\[E\d{4}\])?: /m,
  /^\s*--> .+:\d+:\d+/m,
  /^\s*(Compiling|Finished|Running) /m,
  /^test result: /m,
  /^running \d+ tests?/m,
  /thread '[^']*' panicked at/,
  /(cargo|rustc|rustup): command not found|command not found: (cargo|rustc|rustup)/,
]

export function looksLikeOutput(text: string): boolean {
  return OUTPUT_PATTERNS.some((re) => re.test(text))
}

/** Longest a user message's text may be when stored or sent to the model: 30k head + 10k tail. */
export const MESSAGE_HEAD = 30_000
export const MESSAGE_TAIL = 10_000

/** How much of a paste the model sees verbatim, next to the parsed result. */
export const EXCERPT_HEAD = 6_000
export const EXCERPT_TAIL = 2_000

/** Diagnostics and failing tests the model and the UI get, at most. */
export const MAX_DIAGNOSTICS = 5
export const MAX_FAILED_TESTS = 20

export type Paste = {
  /** What the learner wrote around the pasted output (may be empty). */
  prose: string
  /** The pasted output itself, as sent. */
  output: string
}

// A fenced block: an opening run of 3+ backticks (optional info string), the
// body, then the same run on its own line. The prompt input picks a fence longer
// than any backtick run inside the paste, so the body can't end early.
const FENCE = /^(`{3,})[^\n`]*\n([\s\S]*?)\n\1[ \t]*$/gm

/**
 * Finds pasted cargo/rustc output in a user message: fenced blocks whose
 * body looks like output (the prompt input fences every paste), or else the whole
 * text when it looks like output. Null when there is none.
 */
export function splitPaste(text: string): Paste | null {
  const outputs: string[] = []
  const prose = text.replace(FENCE, (block, _fence: string, body: string) => {
    if (!looksLikeOutput(body)) return block
    outputs.push(body)
    return ""
  })
  if (outputs.length > 0) return { prose: prose.replace(/\n{3,}/g, "\n\n").trim(), output: outputs.join("\n") }
  return looksLikeOutput(text) ? { prose: "", output: text } : null
}

/** The CargoResult cut down for the model and the UI: 5 diagnostics, failing tests only. */
export function compactResult(result: CargoResult): CargoResult {
  return {
    ...result,
    tests: result.tests.filter((t) => !t.ok).slice(0, MAX_FAILED_TESTS),
    diagnostics: result.diagnostics.slice(0, MAX_DIAGNOSTICS),
  }
}

function fence(text: string): string {
  const longest = Math.max(2, ...(text.match(/`+/g) ?? []).map((run) => run.length))
  const f = "`".repeat(longest + 1)
  return `${f}text\n${text}\n${f}`
}

/**
 * The text the model gets in place of a paste: the learner's own words, the
 * server's parse of the output, and a head + tail excerpt. The model never
 * has to repeat the paste to have it parsed.
 */
export function pasteForModel(paste: Paste, result: CargoResult = parseCargoOutput(paste.output)): string {
  const lines = paste.output.split("\n").length
  const cut = paste.output.length > EXCERPT_HEAD + EXCERPT_TAIL
  const excerpt = capHeadTail(paste.output, EXCERPT_HEAD, EXCERPT_TAIL)
  return [
    paste.prose,
    `[The learner pasted cargo/rustc output: ${lines} lines, ${paste.output.length} characters. The server has parsed it and saved the attempt; use the parsed result below, don't ask them to paste it again.]`,
    `Parsed result (JSON; at most ${MAX_DIAGNOSTICS} diagnostics, "tests" lists failing tests only, at most ${MAX_FAILED_TESTS}):\n${JSON.stringify(compactResult(result))}`,
    cut
      ? `Excerpt (the first ${EXCERPT_HEAD} and last ${EXCERPT_TAIL} characters):\n${fence(excerpt)}`
      : `The output:\n${fence(excerpt)}`,
  ]
    .filter(Boolean)
    .join("\n\n")
}
