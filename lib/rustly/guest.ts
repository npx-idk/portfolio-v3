import type { Module } from "./backbone"
import { lookupErrorCode, searchCorpus } from "./corpus"

const MAX_INPUT = 10

/** "e382" -> "E0382". Anything that is not one to four digits with an optional E is null. */
export function normalizeErrorCode(input: string | undefined): string | null {
  const trimmed = (input ?? "").trim()
  if (trimmed.length === 0 || trimmed.length > MAX_INPUT) return null
  const m = /^[eE]?(\d{1,4})$/.exec(trimmed)
  return m ? `E${m[1].padStart(4, "0")}` : null
}

export type GuestLookup =
  | { code: string; explanation: string }
  | { code: string | null; missing: true }
  | null

/** Look up an error code for a guest. Null when nothing was asked. */
export function lookupForGuest(input: string | undefined): GuestLookup {
  if (!input || input.trim() === "") return null
  const code = normalizeErrorCode(input)
  if (!code) return { code: null, missing: true }
  const found = lookupErrorCode(code)
  if (!found) return { code, missing: true }
  return { ...found, explanation: absolutizeLinks(found.explanation) }
}

const ERROR_DOCS = "https://doc.rust-lang.org/error_codes/"

/** Error explanations link relative to the Rust docs site; point them there so they work from /rustly. */
export function absolutizeLinks(markdown: string): string {
  return markdown.replace(/(\]\()([^)\s]+)(\))/g, (all, open, href, close) => {
    if (href.startsWith("#") || /^[a-z][a-z0-9+.-]*:/i.test(href)) return all
    try {
      return `${open}${new URL(href, ERROR_DOCS).href}${close}`
    } catch {
      return all
    }
  })
}

const BOOK_BASE = "https://doc.rust-lang.org/book/"

/** A bundled book chunk ref -> its doc.rust-lang.org page, with any "-part-N" removed from the anchor. */
export function bookUrl(ref: string): string {
  const [chapter, slug] = ref.split("#", 2)
  const page = `${BOOK_BASE}${chapter}.html`
  const anchor = slug?.replace(/-part-\d+$/, "")
  return anchor ? `${page}#${anchor}` : page
}

const EXCERPT_MAX = 400
// More hits than we show: backbone hits and same-section parts are dropped.
const SEARCH_POOL = 40

/** Book links are relative to the book, so keep their text and drop the target; drop mdBook comments and tags too. */
export function unlink(text: string): string {
  return text
    .replace(/<!--[\s\S]*?-->/g, "")
    // mdBook wrappers such as <Listing number="4-1" caption="..."> on lines of their own.
    .replace(/^<\/?[A-Za-z][\w-]*(?:\s[^>]*)?>[ \t]*$/gm, "")
    // Whole-line elements such as <span class="filename">…</span> or <a id="…"></a>.
    .replace(/^<([A-Za-z][\w-]*)[^>\n]*>.*<\/\1>[ \t]*$/gm, "")
    // Code blocks that only hold an mdBook {{#include}} have nothing to show here.
    .replace(/^```[^\n]*\n(?:\{\{#[^}\n]*\}\}\n)+```[ \t]*$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/^\[[^\]\n]+\]:.*$/gm, "")
    .replace(/!\[[^\]]*\](?:\([^)\n]*\)|\[[^\]\n]*\])/g, "")
    .replace(/\[([^\]]*)\](?:\([^)\n]*\)|\[[^\]\n]*\])/g, "$1")
}

/** Cut to at most 400 chars at a word boundary, ending in "…". */
function shorten(text: string): string {
  const flat = unlink(text).trim()
  if (flat.length <= EXCERPT_MAX) return flat
  let cut = flat.slice(0, EXCERPT_MAX)
  // Never end inside a code block: stop before an unclosed fence.
  if ((cut.match(/```/g)?.length ?? 0) % 2 === 1) cut = cut.slice(0, cut.lastIndexOf("```"))
  const space = cut.search(/\s\S*$/)
  return `${(space > 0 ? cut.slice(0, space) : cut).trimEnd()}…`
}

export type Reading = { title: string; excerpt: string; url: string }

/** Rust Book sections matching a module's title and concepts, one per page anchor. */
export function moduleReadings(mod: Module, limit = 5): Reading[] {
  const query = [mod.title, ...mod.concepts.map((c) => c.title)].join(" ")
  const seen = new Set<string>()
  const readings: Reading[] = []
  for (const hit of searchCorpus(query, SEARCH_POOL)) {
    if (readings.length >= limit) break
    if (hit.source !== "book") continue
    const url = bookUrl(hit.ref)
    if (seen.has(url)) continue
    seen.add(url)
    readings.push({ title: hit.title, excerpt: shorten(hit.text), url })
  }
  return readings
}
