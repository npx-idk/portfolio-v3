import { readFileSync } from "node:fs"
import path from "node:path"
import { loadBackbone } from "./backbone"

type Chunk = { ref: string; title: string; text: string }
const MAX_HIT_TEXT = 1500

function excerpt(text: string): string {
  return text.length <= MAX_HIT_TEXT ? text : `${text.slice(0, MAX_HIT_TEXT - 1)}…`
}

export type CorpusHit = { source: "book" | "backbone"; title: string; ref: string; text: string }

let errorIndex: Record<string, string> | null = null
let bookChunks: Chunk[] | null = null

function readJson<T>(name: string): T {
  return JSON.parse(readFileSync(path.join(process.cwd(), "rustly", name), "utf8")) as T
}

export function lookupErrorCode(code: string): { code: string; explanation: string } | null {
  const m = /^E?(\d{4})$/i.exec(code.trim())
  if (!m) return null
  errorIndex ??= readJson<Record<string, string>>("error-index.json")
  const key = `E${m[1]}`
  const explanation = Object.hasOwn(errorIndex, key) ? errorIndex[key] : undefined
  return explanation === undefined ? null : { code: key, explanation }
}

function stem(word: string): string {
  return word.replace(/(ing|ed|es|s)$/, "").replace(/e$/, "")
}

function terms(s: string): string[] {
  return (s.toLowerCase().match(/[a-z0-9_]+/g) ?? []).filter((w) => w.length > 1).map(stem)
}

function score(queryTerms: string[], title: string, text: string): number {
  const titleTerms = new Set(terms(title))
  const counts = new Map<string, number>()
  for (const t of terms(text)) counts.set(t, (counts.get(t) ?? 0) + 1)
  let total = 0
  for (const q of queryTerms) {
    if (titleTerms.has(q)) total += 3
    const n = counts.get(q) ?? 0
    if (n > 0) total += 2 + Math.min(Math.log2(n), 3) // reward covering more query terms over repeating one
  }
  // Length normalisation so large chunks do not win on size alone.
  return total / Math.max(1, Math.sqrt(text.length / 2000))
}

export function searchCorpus(query: string, limit = 5): CorpusHit[] {
  const q = [...new Set(terms(query))]
  if (q.length === 0 || limit <= 0) return []
  bookChunks ??= readJson<Chunk[]>("book-chunks.json")

  const scored: { hit: CorpusHit; score: number }[] = []
  for (const c of bookChunks) {
    const s = score(q, c.title, c.text)
    if (s > 0) scored.push({ hit: { source: "book", title: c.title, ref: c.ref, text: excerpt(c.text) }, score: s })
  }
  for (const m of loadBackbone().modules) {
    for (const c of m.concepts) {
      const s = score(q, c.title, "")
      if (s > 0) scored.push({ hit: { source: "backbone", title: c.title, ref: `${m.id}#${c.id}`, text: c.title }, score: s })
    }
  }
  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((s) => s.hit)
}
