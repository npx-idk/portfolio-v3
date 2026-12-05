// Builds rustly/error-index.json and rustly/book-chunks.json from the public
// rust-lang/rust and rust-lang/book repositories (shallow sparse clones).
// Run: npx tsx scripts/rustly/build-corpus.ts
import { execFileSync } from "node:child_process"
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"

const OUT = path.join(process.cwd(), "rustly")

function git(args: string[], cwd?: string): string {
  return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim()
}

function sparseClone(url: string, sparsePath: string, dir: string): string {
  git(["clone", "--depth", "1", "--filter=blob:none", "--sparse", url, dir])
  git(["sparse-checkout", "set", sparsePath], dir)
  return git(["rev-parse", "HEAD"], dir)
}

function slug(heading: string): string {
  return heading
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
}

type Chunk = { ref: string; title: string; text: string }

const MAX_CHUNK = 4000
const MIN_CHUNK = 400

// Split text into pieces of at most MAX_CHUNK chars, at paragraph boundaries
// (falling back to line boundaries for a single oversized paragraph).
function splitText(text: string): string[] {
  const units: string[] = []
  for (const para of text.split(/\n\s*\n/)) {
    if (para.length <= MAX_CHUNK) units.push(para)
    else {
      let buf = ""
      for (const line of para.split("\n")) {
        if (buf && buf.length + line.length + 1 > MAX_CHUNK) {
          units.push(buf)
          buf = ""
        }
        buf = buf ? `${buf}\n${line}` : line
      }
      if (buf) units.push(buf)
    }
  }
  const pieces: string[] = []
  let cur = ""
  for (const u of units) {
    if (cur && cur.length + u.length + 2 > MAX_CHUNK) {
      pieces.push(cur)
      cur = ""
    }
    cur = cur ? `${cur}\n\n${u}` : u
  }
  if (cur) pieces.push(cur)
  return pieces
}

function chunkChapter(stem: string, markdown: string): Chunk[] {
  const chunks: Chunk[] = []
  const used = new Set<string>()
  let h1 = ""
  let h2 = ""
  let title = ""
  let lines: string[] = []
  let inFence = false
  let carry = ""
  const flush = (last = false) => {
    const body = lines.join("\n").trim()
    if (!title || (!body && !carry)) return
    // Fold tiny sections (e.g. a heading right before a subsection) into the next one.
    const text = carry ? (body ? `${carry}\n\n${body}` : carry) : body
    if (text.length < MIN_CHUNK && !last) {
      carry = carry ? text : `${title}\n\n${body}`
      return
    }
    carry = ""
    let base = `${stem}#${slug(title.includes(": ") ? title.split(": ").slice(1).join(": ") : title)}`
    for (let n = 2; used.has(base); n++) base = `${base}-${n}`
    used.add(base)
    splitText(text).forEach((piece, i) => {
      chunks.push({ ref: i === 0 ? base : `${base}-part-${i + 1}`, title, text: piece })
    })
  }
  for (const line of markdown.replace(/\r\n/g, "\n").split("\n")) {
    if (line.startsWith("```")) inFence = !inFence
    const m = !inFence && /^(#{1,3})\s+(.+?)\s*$/.exec(line)
    if (m) {
      const level = m[1].length
      const heading = m[2]
      if (level === 1 && !h1) {
        h1 = heading
        title = heading
        lines = []
        continue
      }
      if (level === 2) {
        flush()
        h2 = heading
        title = heading
        lines = []
        continue
      }
      if (level === 3) {
        flush()
        title = h2 ? `${h2}: ${heading}` : heading
        lines = []
        continue
      }
    }
    lines.push(line)
  }
  flush(true)
  return chunks
}

function main() {
  const tmp = mkdtempSync(path.join(tmpdir(), "rustly-corpus-"))
  try {
    const rustDir = path.join(tmp, "rust")
    const bookDir = path.join(tmp, "book")
    const rustSha = sparseClone(
      "https://github.com/rust-lang/rust",
      "compiler/rustc_error_codes/src/error_codes",
      rustDir,
    )
    const bookSha = sparseClone("https://github.com/rust-lang/book", "src", bookDir)

    const codesDir = path.join(rustDir, "compiler/rustc_error_codes/src/error_codes")
    const errors: Record<string, string> = {}
    for (const f of readdirSync(codesDir).sort()) {
      if (/^E\d{4}\.md$/.test(f)) errors[f.slice(0, 5)] = readFileSync(path.join(codesDir, f), "utf8").trim()
    }

    const srcDir = path.join(bookDir, "src")
    const chunks: Chunk[] = []
    for (const f of readdirSync(srcDir).sort()) {
      if (/^ch\d.*\.md$/.test(f)) chunks.push(...chunkChapter(f.slice(0, -3), readFileSync(path.join(srcDir, f), "utf8")))
    }

    writeFileSync(path.join(OUT, "error-index.json"), JSON.stringify(errors))
    writeFileSync(path.join(OUT, "book-chunks.json"), JSON.stringify(chunks))
    console.log(`error codes: ${Object.keys(errors).length} (rust ${rustSha})`)
    console.log(`book chunks: ${chunks.length} (book ${bookSha})`)
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}

main()
