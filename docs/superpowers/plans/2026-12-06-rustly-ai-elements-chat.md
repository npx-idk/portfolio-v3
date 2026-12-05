# Rustly Chat on AI Elements Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild Rustly's chat UI on AI Elements (Conversation, Message, Prompt input, Tool, Confirmation, Reasoning, Code block) while keeping Rustly's look and every current chat behaviour.

**Architecture:** AI Elements are installed as source into `components/ai-elements/` and themed through shadcn CSS variables scoped to `.rustly`. `Chat.tsx` and `MessageView.tsx` are rewritten to compose them; `CargoCard` and the plan's before/after body stay custom and render inside the standard components. Server, stored messages and guest pages are untouched.

**Tech Stack:** Next.js 16, React 19, Tailwind 4, shadcn (style `radix-lyra`, `components.json` present), AI Elements registry (`https://registry.ai-sdk.dev`), `@ai-sdk/react` useChat, streamdown, shiki, use-stick-to-bottom, Vitest (node env; component tests via `react-dom/server` `renderToStaticMarkup`).

**Spec:** `docs/superpowers/specs/2026-12-06-rustly-ai-elements-chat-design.md`

## Global Constraints

- Install with `npx ai-elements@latest add <names>` (or `npx shadcn@latest add https://registry.ai-sdk.dev/<name>.json`). Never pass `--overwrite`; after installing, `git diff --stat components/ui app/globals.css` must show no changes to files that existed before (restore with `git checkout -- <file>` if the installer touched them). New primitives under `components/ui/` are fine.
- Styling stays inside `/rustly`: theme variables go in `app/rustly/rustly.css` under `.rustly` (and its dark selector); no edits to `app/globals.css`.
- Chat assistant markdown must not render raw HTML: `<img src=x onerror=alert(1)>` in model text renders as text, not an element. Links open in a new tab with `rel="noopener noreferrer"`.
- `components/rustly/MessageView.tsx` keeps exporting `Markdown` (react-markdown, no raw HTML) for the guest pages.
- Behaviour kept: Enter sends, Shift+Enter newline; input disabled while `submitted`/`streaming` and while the plan card awaits an answer, with today's placeholders ("Answer the plan card above first", "The tutor is replying…", "Ask a question, or paste cargo output", "Say hello to start planning"); the empty-thread intro text; the error card ("The tutor couldn't reply." + readable reason + "Try again" with today's regenerate/sendMessage logic); mascot states; `router.refresh()` on finish; the transport sending only the newest message.
- Look: paper/graphite tokens (`--r-*`), Instrument Serif headings, Geist text, Geist Mono for code and labels, light + dark, usable at 390×844.
- Never modify, move, delete or print `.env.local`. Verification: `pnpm test`, `npx tsc --noEmit`, `npx eslint components/rustly components/ai-elements app/rustly lib/rustly`, `pnpm build`. Not `pnpm typecheck`.

## Review Focus

1. Model text containing raw HTML or a `javascript:` link → shown as text / link dropped, no element injected (Task 1).
2. A long reply streaming in while the learner has scrolled up to reread → view does not yank to the bottom; the scroll-to-latest button appears (Task 1, browser check in Task 2).
3. Plan card awaiting approval after a reload → Confirmation shows Approve / Change buttons and the composer is locked; after answering, the decision shows as accepted / rejected (Task 2).
4. Reasoning parts present for Gemini turns but absent for Claude turns, or a reasoning part with empty text → no empty "Thinking" box (Task 2).
5. Phone width 390px: prompt input, code blocks (horizontal scroll, not page overflow) and plan card fit (Task 2 browser check).

---

### Task 1: Install AI Elements, theme, and messages on Message/Conversation

**Files:**
- Create: `components/ai-elements/*` (installer output: conversation, message, code-block, loader, shimmer and their primitives), `components/rustly/MessageView.test.tsx`
- Modify: `app/rustly/rustly.css` (shadcn vars for `.rustly`: `--foreground --card --card-foreground --popover --popover-foreground --primary --primary-foreground --secondary --secondary-foreground --muted --muted-foreground --accent --accent-foreground --border --input --ring --radius` from `--r-*` tokens, light and dark), `components/rustly/MessageView.tsx`, `components/rustly/Chat.tsx`, `package.json`, `pnpm-lock.yaml`

**Interfaces:**
- Produces: `MessageView({ message, modules, busy, onApproval })` (same props as today), still exporting `Markdown`; `TutorResponse({ text }: { text: string })` in `MessageView.tsx` — the assistant markdown renderer (AI Elements' message response, configured without raw HTML, Rust code highlighted with copy button).
- [ ] **Step 1: Failing tests** (`MessageView.test.tsx`, `renderToStaticMarkup`): an assistant message whose text is `"Hi <img src=x onerror=alert(1)>"` renders no `<img` tag; a `[x](javascript:alert(1))` link renders no `javascript:` href; a fenced ```` ```rust ```` block renders the code text; a user message renders its text; a `data-cargo` part still renders `CargoCard` content (e.g. the error code).
- [ ] **Step 2:** `npx vitest run components/rustly/MessageView.test.tsx` → FAIL.
- [ ] **Step 3:** Install; theme; rebuild `MessageView` on `Message`/`MessageContent` + `TutorResponse`; replace the window-scroll effects in `Chat.tsx` with `Conversation`/`ConversationContent`/`ConversationScrollButton` (chat column is a `100dvh`-minus-topbar flex column: conversation scrolls, composer area pinned below); "Tutor is thinking…" via Loader or Shimmer. Keep `Composer` for now.
- [ ] **Step 4:** tests PASS; tsc; eslint; `pnpm build`.
- [ ] **Step 5:** Commit `feat(rustly): chat messages on AI Elements`.

### Task 2: Prompt input, Tool, Confirmation, Reasoning, and browser check

**Files:**
- Create: installer output for prompt-input, tool, confirmation, reasoning
- Modify: `components/rustly/Chat.tsx`, `components/rustly/MessageView.tsx`, `components/rustly/PlanCard.tsx` (export the before/after body as `PlanDiff({ plan, reason, modules })`; buttons move to Confirmation), `components/rustly/ToolCard.tsx` (generic tool card removed; `CargoCard` stays), `lib/rustly/tutor/agent.ts` (request Gemini thought summaries: `providerOptions: { google: { thinkingConfig: { includeThoughts: true } } }` on the agent/call so reasoning parts stream), delete `components/rustly/Composer.tsx` once unused
- Test: extend `components/rustly/MessageView.test.tsx`

**Interfaces:**
- Consumes: `MessageView`, `TutorResponse` (Task 1); `pickModel`/`resolveModel` (existing).
- Produces: `PlanDiff` in `PlanCard.tsx`.
- [ ] **Step 1: Failing tests:** a `tool-draftPlan` part in `approval-requested` renders the plan's module titles and both actions (labels "Approve plan" and "Change something"); the same part in `output-available` with an approval `approved: true` renders an accepted state and no buttons; a `reasoning` part with text renders "Thinking"-style trigger; a `reasoning` part with empty text renders nothing; a generic tool part (e.g. `tool-lookupErrorCode`, `output-available`) renders its tool name.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. Prompt input keeps every Composer behaviour from Global Constraints (Enter/Shift+Enter, disabled + placeholders, typing → mascot "listening", paste of cargo output works); submit button shows stop while streaming (calls `stop`).
- [ ] **Step 4:** tests PASS; tsc; eslint; `pnpm build`.
- [ ] **Step 5: Visual check.** A headless browser can't sign in with GitHub, and the owner's dev server holds the local database, so: (a) write a scratch script (in `/private/tmp/claude-501/s/908340268489/scratchpad/`, never in the repo) that renders `MessageView` fixtures — user message, assistant text with a Rust code block, cargo card, plan card pending and accepted, reasoning, a generic tool — to HTML with the built Rustly CSS, and screenshot it light, dark and 390×844 with Playwright from `/private/tmp/claude-501/s/908340268489/scratchpad/stickerkit` (chromium executablePath `$HOME/Library/Caches/ms-playwright/chromium_headless_shell-1254/chrome-headless-shell-mac-arm64/chrome-headless-shell`); (b) against the owner's running server at `http://localhost:3000` (don't stop or restart it), confirm guest pages still load (course, `?code=e382#lookup`, module 4). Report that the live signed-in chat needs the owner's manual check.
- [ ] **Step 6:** Commit `feat(rustly): prompt input, tools, plan confirmation and reasoning on AI Elements`.
