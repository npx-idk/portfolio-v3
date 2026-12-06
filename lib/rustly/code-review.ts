import { randomUUID } from "node:crypto"
import type { Db } from "./db/client"
import { codeReview } from "./db/schema"
import { getExercise } from "./exercises"

export const MAX_REVIEW_CODE = 20_000
export const CODE_TOO_LONG = "Paste at most 20,000 characters for a review."
export const EXERCISE_NOT_FOUND = "Exercise not found."

export type CodeAnalysis = { clones: number; unwraps: number; lines: number }

const isIdent = (c: string | undefined) => !!c && /[A-Za-z0-9_]/.test(c)
const isSpace = (c: string | undefined) => !!c && /\s/.test(c)

/**
 * Counts `.clone()` and `.unwrap()` calls outside comments and string or char
 * literals, allowing whitespace (`. clone ()`). lines = non-empty lines.
 *
 * A simple character scanner, good enough for a review tally, not a Rust
 * lexer. Known limits: a raw string (r"..." or r#"..."#) is read as a plain
 * string, so a `"` inside r#"..."# ends it early; block comments are not
 * nested.
 */
export function analyzeCode(code: string): CodeAnalysis {
  // Code with comments and literals blanked out (newlines kept).
  let out = ""
  let i = 0
  const n = code.length
  while (i < n) {
    const c = code[i]
    const next = code[i + 1]
    if (c === "/" && next === "/") {
      while (i < n && code[i] !== "\n") i++
    } else if (c === "/" && next === "*") {
      const end = code.indexOf("*/", i + 2)
      const stop = end === -1 ? n : end + 2
      out += code.slice(i, stop).replace(/[^\n]/g, " ")
      i = stop
    } else if (c === '"') {
      i++
      while (i < n && code[i] !== '"') {
        if (code[i] === "\\") i++
        else if (code[i] === "\n") out += "\n"
        i++
      }
      i++
      out += " "
    } else if (c === "'") {
      // A char literal ('a', '\n', '\u{1F600}', '"'); otherwise a lifetime ('a).
      if (next === "\\") {
        const end = code.indexOf("'", i + 3)
        i = end === -1 ? n : end + 1
        out += " "
      } else {
        const cp = code.codePointAt(i + 1)
        const width = cp !== undefined && cp > 0xffff ? 2 : 1
        if (next !== undefined && code[i + 1 + width] === "'") {
          i += 2 + width
          out += " "
        } else {
          out += c
          i++
        }
      }
    } else {
      out += c
      i++
    }
  }

  const count = (name: string) => {
    let total = 0
    let at = out.indexOf(name)
    while (at !== -1) {
      if (!isIdent(out[at - 1]) && !isIdent(out[at + name.length])) {
        let b = at - 1
        while (isSpace(out[b])) b--
        let a = at + name.length
        while (isSpace(out[a])) a++
        if (out[b] === "." && out[a] === "(") {
          a++
          while (isSpace(out[a])) a++
          if (out[a] === ")") total++
        }
      }
      at = out.indexOf(name, at + name.length)
    }
    return total
  }

  return {
    clones: count("clone"),
    unwraps: count("unwrap"),
    lines: code.split("\n").filter((l) => l.trim() !== "").length,
  }
}

/**
 * Stores a review's counts (never the code). Throws CODE_TOO_LONG over 20,000
 * characters, or EXERCISE_NOT_FOUND when exerciseId isn't one of the user's.
 */
export async function saveCodeReview(
  db: Db,
  userId: string,
  input: { exerciseId?: string; code: string },
): Promise<{ id: string } & CodeAnalysis> {
  if (input.code.length > MAX_REVIEW_CODE) throw new Error(CODE_TOO_LONG)
  if (input.exerciseId !== undefined && !(await getExercise(db, userId, input.exerciseId))) {
    throw new Error(EXERCISE_NOT_FOUND)
  }
  const analysis = analyzeCode(input.code)
  const id = randomUUID()
  await db.insert(codeReview).values({ id, userId, exerciseId: input.exerciseId ?? null, ...analysis })
  return { id, ...analysis }
}
