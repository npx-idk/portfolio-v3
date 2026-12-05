# Rustly chat on AI Elements: design

**Intent:** the owner wants Rustly's chat built on the standard AI SDK UI components (AI Elements) instead of hand-built ones, so the chat is easier to extend later ("i want the standard components", 2026-12-06). Builds on `2026-12-05-rustly-design.md`.

## Goals
- Chat UI made from AI Elements: Conversation, Message (with its markdown response), Prompt input, Tool, Confirmation, Reasoning, Code block, Loader/Shimmer.
- It still looks like Rustly: paper/graphite colours, Instrument Serif headings, Geist text, Geist Mono code and labels, light and dark.
- Everything the chat does today keeps working.

## Non-goals
- Changing the server, the tutor, the stored message format, the rail, the mascot or guest mode.
- Attachments, model pickers, branches or other AI Elements features Rustly doesn't use.

## Anti-goals
- Rendering raw HTML from model output (Phase 1 rule: markdown without raw HTML).
- Overwriting the portfolio's existing `components/ui/*` files, or restyling anything outside `/rustly`.
- Losing behaviour: Enter to send / Shift+Enter newline, the paste hint, disabled input while replying or while the plan card waits, retry after errors, the mascot's reactions, `router.refresh()` after a reply.

## Approaches
- **AI Elements themed through shadcn variables scoped to `.rustly` (chosen).** `app/rustly/rustly.css` already maps shadcn's `--background` etc. to Rustly tokens; fill in the rest so installed components pick up the look with minimal edits.
- AI Elements in their stock look: rejected — clashes with the rest of Rustly.
- Swap in only a few pieces: rejected — the owner asked for the standard components.

## Decided
- Install with the official AI Elements installer into `components/ai-elements/`. Registry shadcn primitives it brings are added to `components/ui/` only if missing; existing files there are never overwritten.
- Mapping: hand-rolled window scrolling → **Conversation** (the chat column becomes a viewport-height area; messages scroll inside it, prompt input pinned beneath; "scroll to latest" button). Markdown in `MessageView` → **Message** + its response renderer with highlighted, copyable code blocks (Rust). `Composer` → **Prompt input**. Generic `ToolCard` → **Tool**. Plan approve/decline → **Confirmation** wrapping the existing before/after plan content. Model reasoning parts → **Reasoning** (collapsed "Thinking"); Gemini thought summaries are requested so there is something to show. "Tutor is thinking…" → Loader/Shimmer.
- Stay custom, rendered inside the standard components: `CargoCard` (compiler result) and the plan's before/after body (from `PlanCard`). Error-and-retry card, rail, mascot unchanged.
- The exported `Markdown` used by guest pages stays raw-HTML-free.

## Left to the builder
- Exact spacing and type sizes within the Rustly look; which shadcn primitives the installer needs; icon library (lucide comes with AI Elements — acceptable inside the chat).
