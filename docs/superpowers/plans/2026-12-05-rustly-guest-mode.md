# Rustly Guest Mode Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A "Skip — just read the course" button lets visitors read the Rustly course, module pages with Rust Book excerpts, and an error-code lookup, without signing in and without ever reaching the tutor.

**Architecture:** A server action sets an httpOnly `rustly_guest` cookie. A new `getViewer()` returns user, guest or null; `/rustly` and `/rustly/learn/[module]` render a read-only guest view for guests. Guest views only read bundled files (`rustly/backbone.yaml`, `rustly/book-chunks.json`, `rustly/error-index.json`) — no database, no model.

**Tech Stack:** Next.js 16 App Router (server components, server actions, `cookies()`), existing `lib/rustly` modules, react-markdown (already installed), Vitest.

**Spec:** `docs/superpowers/specs/2026-12-05-rustly-guest-mode-design.md` (builds on `docs/superpowers/specs/2026-12-05-rustly-design.md`).

## Global Constraints

- Guests: no model call, no database read or write, no access to `/api/rustly/tutor` (it keeps using `getUser()` → 401).
- Cookie: name `rustly_guest`, value `1`, httpOnly, sameSite `lax`, path `/rustly`, maxAge 30 days (`2592000`), `secure` in production.
- Button copy: "Skip — just read the course". Note under it: "You can read the course without an account. The tutor needs sign-in."
- Guest card copy: "The tutor is for signed-in learners." with the existing GitHub sign-in button and a note that sign-in is invite-only for now.
- Error lookup miss: "No explanation found for that code."
- Book links: `https://doc.rust-lang.org/book/<chapter-stem>.html#<slug>`, with any trailing `-part-N` removed from the slug.
- Signing in clears the guest cookie; signed-in users always see today's views (user wins over cookie).
- Look: existing Rustly look (paper/ink/graphite, Instrument Serif headings, Geist, Geist Mono); markdown rendered without raw HTML.
- Copy: sentence case, plain words. Verification: `pnpm test`, `npx tsc --noEmit`, `npx eslint <paths>` (not `pnpm typecheck`).

## Review Focus

1. A guest opens `/rustly/learn/<unknown>` → 404, same as signed-in users (Task 3).
2. A guest submits the error lookup with junk (`?code=<script>`, `?code=` empty, `?code=e382`, 500 chars) → no crash, no HTML injection; lowercase/missing `E` normalised; misses show the fixed message (Task 2).
3. A guest's browser POSTs to `/api/rustly/tutor` with the guest cookie → 401, nothing written (Task 1).
4. A signed-in user who still has an old guest cookie → sees their normal dashboard and chat, never the guest view (Task 1).
5. Signed out with no cookie → `/rustly` and module pages redirect to `/rustly/signin`, as today (Task 1).

---

### Task 1: Guest cookie, `getViewer()`, and the skip button

**Files:**
- Create: `lib/rustly/viewer.ts`, `app/rustly/signin/actions.ts`
- Modify: `components/rustly/SignIn.tsx` (add skip button + note; clear guest cookie before GitHub sign-in), `app/rustly/layout.tsx` (header shows "Guest · Sign in" link for guests)
- Test: `lib/rustly/viewer.test.ts`, extend `app/api/rustly/tutor/route.test.ts`

**Interfaces:**
- Produces:
  ```ts
  GUEST_COOKIE = "rustly_guest"
  type Viewer = { kind: "user"; user: RustlyUser } | { kind: "guest" } | null
  resolveViewer(user: RustlyUser | null, guestCookie: string | undefined): Viewer   // pure
  getViewer(): Promise<Viewer>          // getUser().catch(()=>null) + cookies()
  // app/rustly/signin/actions.ts ("use server")
  startGuest(): Promise<never>          // sets cookie per Global Constraints, redirect("/rustly")
  clearGuest(): Promise<void>           // deletes the cookie (path /rustly)
  ```
- [ ] **Step 1: Failing tests** — `resolveViewer(user, "1")` → `{kind:"user"}`; `resolveViewer(null, "1")` → `{kind:"guest"}`; `resolveViewer(null, undefined)` → `null`; `resolveViewer(null, "0")` → `null`. Route test: POST with a `rustly_guest=1` cookie and `getUser` mocked to null → 401 and no rows in `chat_message`.
- [ ] **Step 2:** `pnpm test` → FAIL.
- [ ] **Step 3:** Implement. `SignIn.tsx`: the skip button is a `<form action={startGuest}>` submit button under the GitHub button; the GitHub click awaits `clearGuest()` before `authClient.signIn.social`.
- [ ] **Step 4:** `pnpm test` → PASS; `npx tsc --noEmit`; `npx eslint lib/rustly app/rustly components/rustly`.
- [ ] **Step 5:** Commit `feat(rustly): skip sign-in to read the course as a guest`.

### Task 2: Guest course page with error lookup

**Files:**
- Create: `components/rustly/guest/GuestCourse.tsx`, `components/rustly/guest/ErrorLookup.tsx`, `components/rustly/guest/TutorSignInCard.tsx`, `lib/rustly/guest.ts`
- Modify: `app/rustly/page.tsx` (use `getViewer()`: user → existing dashboard; guest → `<GuestCourse code={searchParams.code} />`; null → `redirect("/rustly/signin")`)
- Test: `lib/rustly/guest.test.ts`

**Interfaces:**
- Consumes: `loadBackbone()`, `lookupErrorCode(code)`, `getViewer()` (Task 1).
- Produces:
  ```ts
  normalizeErrorCode(input: string | undefined): string | null   // "e382"→"E0382", "0382"→"E0382", "E0382 "→"E0382"; >10 chars, non [eE]?\d{1,4} → null
  lookupForGuest(input: string | undefined): { code: string; explanation: string } | { code: string | null; missing: true } | null  // null when input empty/undefined
  ```
- [ ] **Step 1: Failing tests** — normalizeErrorCode: `"e382"`→`"E0382"`, `"0382"`→`"E0382"`, `" E0382 "`→`"E0382"`, `"<script>"`→null, `""`→null, 500×"1"→null. lookupForGuest: `"E0382"` explanation contains "moved"; `"E9999"` → `{code:"E9999", missing:true}`; `"<script>"` → `{code:null, missing:true}`; `undefined` → null.
- [ ] **Step 2:** FAIL. **Step 3:** Implement `lib/rustly/guest.ts`, then the components: course list of 10 modules (number, title, concept titles, boss title) linking to `/rustly/learn/<id>`; `ErrorLookup` is a GET form (`name="code"`) showing the explanation via react-markdown (no raw HTML) or "No explanation found for that code."; `TutorSignInCard` with the Global Constraints copy and a link to `/rustly/signin`.
- [ ] **Step 4:** `pnpm test` → PASS; tsc; eslint.
- [ ] **Step 5:** Commit `feat(rustly): guest course page with error lookup`.

### Task 3: Guest module page with Rust Book excerpts, and browser check

**Files:**
- Create: `components/rustly/guest/GuestModule.tsx`
- Modify: `lib/rustly/guest.ts` (add readings + URL), `app/rustly/learn/[module]/page.tsx` (`getViewer()`: user → existing chat page; guest → `<GuestModule mod={mod} />`; null → redirect; unknown module → `notFound()` for both)
- Test: `lib/rustly/guest.test.ts`

**Interfaces:**
- Consumes: `searchCorpus(query, limit)`, `Module` from backbone, `TutorSignInCard` (Task 2).
- Produces:
  ```ts
  bookUrl(ref: string): string                      // "ch04-02-references-and-borrowing#mutable-references-part-2" → "https://doc.rust-lang.org/book/ch04-02-references-and-borrowing.html#mutable-references"; no "#" → chapter URL
  moduleReadings(mod: Module, limit = 5): { title: string; excerpt: string; url: string }[]  // book hits only, deduped by url, excerpt ≤ 400 chars cut at a word boundary with "…"
  ```
- [ ] **Step 1: Failing tests** — bookUrl for the example above and for `"ch01-01-installation"`; `moduleReadings(ownershipModule)` returns 1–5 items, at least one url containing `ch04`, every excerpt ≤ 401 chars, urls unique.
- [ ] **Step 2:** FAIL. **Step 3:** Implement; `GuestModule`: module number + title (Instrument Serif), concepts list, boss title and brief, "From the Rust Book" list (title, excerpt rendered as markdown without raw HTML, "Read more" opening the url in a new tab with `rel="noopener noreferrer"`), then `TutorSignInCard`. No composer, no rail.
- [ ] **Step 4:** `pnpm test` → PASS; tsc; eslint; `pnpm build` → passes.
- [ ] **Step 5: Browser check** (dev server on a free port, stopped afterwards; Playwright from the scratchpad kit): sign-in page shows the skip button → click → `/rustly` guest course; lookup `e382` shows the E0382 explanation, `zzz` shows the miss message; open module 4 → concepts, boss, book excerpts with working doc.rust-lang.org links, sign-in card, no composer; `/rustly/learn/nope` → 404; fetch `POST /api/rustly/tutor` with the cookie → 401; clear cookies → `/rustly` redirects to sign-in. Screenshots light + dark + 390×844. No database rows created.
- [ ] **Step 6:** Commit `feat(rustly): guest module pages with Rust Book readings`.
