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

function chunkChapter(stem: string, markdown: string): Chunk[] {
  const chunks: Chunk[] = []
  let title = ""
  let lines: string[] = []
  let inFence = false
  const flush = () => {
    const text = lines.join("\n").trim()
    if (title && text) chunks.push({ ref: `${stem}#${slug(title)}`, title, text })
  }
  for (const line of markdown.replace(/\r\n/g, "\n").split("\n")) {
    if (line.startsWith("```")) inFence = !inFence
    const h = !inFence && /^##\s+(.+?)\s*$/.exec(line)
    if (h) {
      flush()
      title = h[1]
      lines = []
    } else {
      lines.push(line)
    }
  }
  flush()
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
