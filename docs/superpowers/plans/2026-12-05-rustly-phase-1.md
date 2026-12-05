# Rustly Phase 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A signed-in, allow-listed learner opens `/rustly`, has a short onboarding chat, approves a plan Rustly drafts for modules 1–3, and is taught module 1 lesson by lesson in a chat that reads pasted `cargo`/`rustc` output, explains errors and tracks progress.

**Architecture:** Next.js App Router pages under `app/rustly/*` and route handlers under `app/api/rustly/*` (Node runtime). Postgres via Drizzle: Neon when `DATABASE_URL` is set, an on-disk PGlite database in `.rustly/` otherwise (same "local fallback" idea as `lib/letters/store.ts`); tests use in-memory PGlite. One AI SDK 7 `ToolLoopAgent` per request, tools backed by small pure modules in `lib/rustly/`.

**Tech Stack:** Next.js 16.1.7, React 19, Tailwind 4, `ai@7` + `@ai-sdk/react` (AI Gateway model strings), `better-auth`, `drizzle-orm` + `drizzle-kit`, `@neondatabase/serverless`, `@electric-sql/pglite`, `zod@4`, `yaml`, Vitest (dev).

**Spec:** `docs/superpowers/specs/2026-12-05-rustly-design.md` (Phase 1 of "Phases"; read "Decided" in full).

## Global Constraints

- Routes: pages under `/rustly`, API under `/api/rustly/*`, auth handler at `/api/auth/[...all]`. All API handlers `export const runtime = "nodejs"`.
- The server never runs `cargo` or `rustc`.
- Sign-in: GitHub only. Allowed emails come from `RUSTLY_ALLOWED_EMAILS` (comma-separated, compared trimmed and lower-cased). Anyone else is refused before a user row is created.
- Every learner-state row has `user_id`. A user can only read and write their own rows.
- Daily spend cap: `RUSTLY_DAILY_CAP_USD`, default `1.00`, per user per UTC day. At or over the cap the tutor makes no model call and replies: "You've reached today's tutor budget ($X.XX). It resets at midnight UTC — your progress is saved."
- Models: `anthropic/claude-sonnet-5-5` for teaching; `anthropic/claude-haiku-5-5` when the latest user message is pasted compiler/test output. Agent `stopWhen: stepCountIs(8)`.
- Answer policy (system prompt): never give a full solution to an exercise the learner hasn't passed unless they type "show me the solution".
- Backbone: `rustly/backbone.yaml`, track "Rust Foundations", the spec's 10 modules in order. A plan may never drop a required concept, put a module before its prerequisites, or skip a boss.
- First plan: modules 1–3 detailed (lessons), modules 4–10 outline only.
- Look: paper `#F4F2EB`, ink `#0A0A0A`, accent graphite `#2B2A27` (light) / `#E4E1DA` (dark), error red `#E7000B` only for errors. Instrument Serif headings, Geist body, Geist Mono for code/labels/numbers. No OS window chrome. Mascot `--brand-primary` is set to the graphite accent on `/rustly`.
- The tutor is labelled "Tutor" in the UI.
- Copy: sentence case, plain words; errors say what happened and what to do.
- Tests: `pnpm test` (Vitest). Also `npx tsc --noEmit` and `npx eslint <changed paths>` (not `pnpm typecheck`, which triggers an install that fails here).
- Secrets only in env vars; `.rustly/` is gitignored.

## Review Focus

1. A pasted output with ANSI colour codes, Windows line endings, or 300 KB of text → colours stripped, input capped at 40,000 characters (keeping the first error block and the test summary), still parsed; never a 500.
2. The daily cap is reached mid-conversation → the learner's message is saved, the fixed cap reply is shown, no model call happens (pinned in Task 4 and Task 9).
3. A GitHub account whose email isn't on the list (or whose primary email is private/missing) → "This tutor is invite-only for now." page; no `user` or `account` row is written (Task 3).
4. The model proposes a plan that drops a required concept or misorders modules → `draftPlan` returns the violations to the model instead of showing a card; the learner never sees an invalid plan (Task 6, Task 9).
5. Reload or open on another laptop mid-lesson, including while a plan card is waiting for approval → the thread, the pending card and the current lesson come back from the database (Task 8, Task 10).

---

## File map

```
rustly/backbone.yaml                 fixed curriculum backbone
rustly/error-index.json              generated: rustc error code → explanation (committed)
rustly/book-chunks.json              generated: Rust Book sections (committed)
scripts/rustly/build-corpus.ts       fetches the two JSON files above
lib/rustly/backbone.ts               load + validate backbone
lib/rustly/db/schema.ts              Drizzle tables (app + Better Auth)
lib/rustly/db/client.ts              getDb(): Neon or PGlite
lib/rustly/allowlist.ts              isAllowed()
lib/rustly/auth.ts                   Better Auth instance, requireUser()
lib/rustly/spend.ts                  cost + daily cap
lib/rustly/cargo-output.ts           parse pasted cargo/rustc output
lib/rustly/corpus.ts                 lookupErrorCode(), searchCorpus()
lib/rustly/plan.ts                   plan types, validatePlan(), versions, position
lib/rustly/store.ts                  attempts, notes, threads, messages, lesson progress
lib/rustly/tutor/tools.ts            tool definitions
lib/rustly/tutor/prompt.ts           system prompt builder
lib/rustly/tutor/agent.ts            createTutor()
app/api/auth/[...all]/route.ts
app/api/rustly/tutor/route.ts
app/rustly/layout.tsx, page.tsx, signin/page.tsx, learn/[module]/page.tsx
components/rustly/*                  chat, cards, rail
```

---

### Task 1: Test harness and the backbone

**Files:**
- Create: `rustly/backbone.yaml`, `lib/rustly/backbone.ts`, `vitest.config.ts`
- Test: `lib/rustly/backbone.test.ts`
- Modify: `package.json` (add `"test": "vitest run"`; dev dep `vitest`; deps `yaml`, `zod`), `.gitignore` (add `.rustly/`)

**Interfaces:**
- Produces:
  ```ts
  type Concept = { id: string; title: string }
  type Module = { id: string; number: number; title: string; prerequisites: string[]; concepts: Concept[]; boss: { title: string; brief: string } }
  type Backbone = { track: string; modules: Module[] }
  loadBackbone(): Backbone            // reads rustly/backbone.yaml once, validates, caches
  parseBackbone(yamlText: string): Backbone   // throws Error listing every problem
  ```

- [ ] **Step 1: Write failing tests**: `loadBackbone()` returns track `"Rust Foundations"`, 10 modules numbered 1–10 with ids in this order: `getting-started, values-types, control-flow-functions, ownership-borrowing, structs-enums, error-handling, collections, traits-generics, lifetimes, final-project`; every module has ≥ 2 concepts and a boss; concept ids are unique across the track; module 4 includes concepts `ownership-move`, `borrowing-refs`, `slices`; module 6 or 7 boss title contains `rf`; `parseBackbone` throws mentioning `"unknown prerequisite"` for a prerequisite id that doesn't exist and `"must come after"` when a module lists a later module as prerequisite.
- [ ] **Step 2:** `pnpm add -D vitest && pnpm add yaml zod && pnpm test` → FAIL (module missing).
- [ ] **Step 3:** Write `rustly/backbone.yaml` (concepts for each module from the spec's PRD topics; module 10 boss is "mini grep"; module 7 boss is the `rf` CLI) and `lib/rustly/backbone.ts` (zod schema + the two cross-checks). `vitest.config.ts` sets `resolve.alias['@']` to the repo root and `environment: "node"`.
- [ ] **Step 4:** `pnpm test` → PASS.
- [ ] **Step 5:** Commit `feat(rustly): curriculum backbone and test harness`.

### Task 2: Database schema and client

**Files:**
- Create: `lib/rustly/db/schema.ts`, `lib/rustly/db/client.ts`, `drizzle.config.ts`, `drizzle/` (generated migrations)
- Test: `lib/rustly/db/client.test.ts`
- Modify: `package.json` (deps `drizzle-orm`, `@neondatabase/serverless`, `@electric-sql/pglite`; dev `drizzle-kit`; script `"db:generate": "drizzle-kit generate"`)

**Interfaces:**
- Produces:
  ```ts
  type Db = PgDatabase<...>  // drizzle instance, same API for Neon and PGlite
  getDb(): Promise<Db>       // DATABASE_URL set → neon-http; else PGlite at .rustly/pglite; runs migrations on first PGlite open
  createTestDb(): Promise<Db> // in-memory PGlite with migrations applied
  ```
  Tables (all app tables have `id text pk`, `user_id text not null` → `user.id`, `created_at timestamptz default now()`): `user`, `session`, `account`, `verification` (Better Auth's columns, generated with `npx @better-auth/cli generate` into this file); `plan_version (version int, plan jsonb, reason text)` unique `(user_id, version)`; `plan_proposal (kind text, payload jsonb, reason text, trigger text, status text)`; `lesson_progress (lesson_id text, status text 'active'|'done', completed_at)` unique `(user_id, lesson_id)`; `attempt (lesson_id text null, source text 'paste', status text 'pass'|'fail'|'compile_error', summary jsonb, raw text)`; `learner_note (text text)`; `chat_thread (module_id text)` unique `(user_id, module_id)`; `chat_message (thread_id, message jsonb /* UIMessage */, position int)`; `spend_event (usd numeric(10,6), model text, day date)`; `settings (daily_cap_usd numeric null)` pk `user_id`. Phase 2 tables (`exercise`, `hint_event`, `concept_mastery`, `xp_event`, `streak`) are not created now.

- [ ] **Step 1: Write failing test**: `createTestDb()` then insert a user, a `plan_version` and read it back; inserting a second `chat_thread` for the same `(user_id, module_id)` throws.
- [ ] **Step 2:** `pnpm test` → FAIL.
- [ ] **Step 3:** Implement schema and client; `pnpm db:generate` writes `drizzle/0000_*.sql`. PGlite migrations via `drizzle-orm/pglite/migrator`.
- [ ] **Step 4:** `pnpm test` → PASS; `npx tsc --noEmit` clean.
- [ ] **Step 5:** Commit `feat(rustly): database schema with Neon and local PGlite`.

### Task 3: Sign-in with GitHub and the allow-list

**Files:**
- Create: `lib/rustly/allowlist.ts`, `lib/rustly/auth.ts`, `lib/rustly/auth-client.ts`, `app/api/auth/[...all]/route.ts`
- Test: `lib/rustly/allowlist.test.ts`
- Modify: `package.json` (dep `better-auth`)

**Interfaces:**
- Consumes: `getDb()`, schema (Task 2).
- Produces:
  ```ts
  isAllowed(email: string | null | undefined, list = process.env.RUSTLY_ALLOWED_EMAILS): boolean
  auth                         // betterAuth({ database: drizzleAdapter(db,{provider:"pg"}), socialProviders:{ github }, databaseHooks:{ user:{ create:{ before } } } })
  requireUser(): Promise<{ id: string; email: string; name: string }>  // in server components/handlers; redirects to /rustly/signin when signed out
  getUser(): Promise<... | null>
  authClient                   // createAuthClient() for the sign-in button
  ```

- [ ] **Step 1: Write failing tests**: `isAllowed("Me@X.com", " me@x.com , b@y.io")` true; `isAllowed("c@z.com", "me@x.com")` false; `isAllowed(null, "me@x.com")` false; `isAllowed("", "")` false; empty or unset list → false for any email.
- [ ] **Step 2:** `pnpm test` → FAIL.
- [ ] **Step 3:** Implement. The `user.create.before` hook returns `false`/throws `APIError("FORBIDDEN")` when `!isAllowed(user.email)`, so no user or account row is written; Better Auth's error redirect goes to `/rustly/signin?error=invite-only`. Env: `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `RUSTLY_ALLOWED_EMAILS`; request GitHub scope `user:email`.
- [ ] **Step 4:** `pnpm test` → PASS.
- [ ] **Step 5:** Add a test with `createTestDb()` calling the hook directly with `{ email: "stranger@x.com" }` and asserting the `user` table is empty afterwards. Run → PASS.
- [ ] **Step 6:** Commit `feat(rustly): GitHub sign-in limited to an allow-list`.

### Task 4: Spend tracking and the daily cap

**Files:**
- Create: `lib/rustly/spend.ts`
- Test: `lib/rustly/spend.test.ts`

**Interfaces:**
- Produces:
  ```ts
  costUsd(model: string, usage: { inputTokens?: number; outputTokens?: number; cachedInputTokens?: number }, gatewayCost?: number): number
  recordSpend(db: Db, userId: string, model: string, usd: number, now?: Date): Promise<void>
  spentToday(db: Db, userId: string, now?: Date): Promise<number>   // UTC day
  dailyCap(db: Db, userId: string): Promise<number>                // settings.daily_cap_usd ?? env ?? 1.00
  overCap(db: Db, userId: string, now?: Date): Promise<{ over: boolean; spent: number; cap: number }>
  CAP_MESSAGE(cap: number): string  // exact copy from Global Constraints
  ```
- [ ] **Step 1: Write failing tests**: `costUsd` uses `gatewayCost` when given; otherwise a price table keyed by model id (check current per-token prices for the two models at implementation time and put them in a `PRICES` const); unknown model → throws. With a test db: two `recordSpend` of 0.40 → `spentToday` 0.80, `overCap` false; a third → over true; a spend dated yesterday UTC doesn't count; `settings.daily_cap_usd = 2` overrides env; `CAP_MESSAGE(1)` equals `"You've reached today's tutor budget ($1.00). It resets at midnight UTC — your progress is saved."`.
- [ ] **Step 2:** `pnpm test` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `pnpm test` → PASS.
- [ ] **Step 5:** Commit `feat(rustly): per-user daily spend cap`.

### Task 5: Reading pasted cargo output, error index and Rust Book search

**Files:**
- Create: `lib/rustly/cargo-output.ts`, `lib/rustly/corpus.ts`, `scripts/rustly/build-corpus.ts`, `rustly/error-index.json`, `rustly/book-chunks.json`, `lib/rustly/__fixtures__/*.txt`
- Test: `lib/rustly/cargo-output.test.ts`, `lib/rustly/corpus.test.ts`

**Interfaces:**
- Produces:
  ```ts
  type Diagnostic = { level: "error" | "warning"; code: string | null; message: string; file: string | null; line: number | null; snippet: string }
  type CargoResult = {
    kind: "test" | "build" | "run" | "toolchain" | "unknown"
    status: "pass" | "fail" | "compile_error" | "unknown"
    tests: { name: string; ok: boolean }[]
    passed: number; failed: number
    diagnostics: Diagnostic[]
    truncated: boolean
  }
  parseCargoOutput(text: string): CargoResult
  lookupErrorCode(code: string): { code: string; explanation: string } | null   // accepts "E0382" or "0382"
  searchCorpus(query: string, limit = 5): { source: "book" | "backbone"; title: string; ref: string; text: string }[]
  ```
- [ ] **Step 1: Fixtures** (real-shaped output, typed in by hand): `move-error.txt` (`error[E0382]: borrow of moved value: \`s\`` with `--> src/main.rs:5:20`), `tests-mixed.txt` (`test result: FAILED. 2 passed; 1 failed`, two `... ok`, one `... FAILED`), `tests-pass.txt`, `warning-only.txt` (unused variable warning, build finishes), `ansi.txt` (same as move-error with `\x1b[0m\x1b[1m\x1b[38;5;9m` codes and `\r\n`), `toolchain.txt` (`zsh: command not found: cargo`), `linker.txt` (`error: linker \`cc\` not found`).
- [ ] **Step 2: Write failing tests**: move-error → `status "compile_error"`, one diagnostic `{code:"E0382", file:"src/main.rs", line:5}`; tests-mixed → `kind "test"`, `status "fail"`, `passed 2, failed 1`, the failing test name present; tests-pass → `"pass"`; warning-only → status not `compile_error`, one warning; ansi → identical result to move-error; toolchain and linker → `kind "toolchain"`; a 300,000-char input → `truncated true`, still finds the first error and the summary line (input capped at 40,000 chars: first 30,000 + last 10,000). `lookupErrorCode("0382")` explanation contains `"moved"`; `lookupErrorCode("E9999")` null; `searchCorpus("borrow moved value")` returns ≥ 1 book result whose ref starts with `ch04`.
- [ ] **Step 3:** `pnpm test` → FAIL.
- [ ] **Step 4:** Write `scripts/rustly/build-corpus.ts` (run with `npx tsx`): downloads `compiler/rustc_error_codes/src/error_codes/E*.md` from the rust-lang/rust GitHub repo (via the GitHub tarball of `master`, no auth) into `{ "E0382": "<markdown>" }`, and the Rust Book `src/ch*.md` from rust-lang/book split by `##` headings into `{ ref: "ch04-01#…", title, text }` chunks. Both MIT/Apache-2.0: keep their license note in a `rustly/CORPUS-LICENSE.md`. Run it once and commit the JSON.
- [ ] **Step 5:** Implement parser and corpus. `searchCorpus` is plain keyword scoring (lower-cased term overlap, title matches ×3) over book chunks and backbone concept titles; no embeddings.
- [ ] **Step 6:** `pnpm test` → PASS.
- [ ] **Step 7:** Commit `feat(rustly): parse pasted cargo output; bundled error index and Rust Book search`.

### Task 6: Plans: shape, validation, versions, position

**Files:**
- Create: `lib/rustly/plan.ts`
- Test: `lib/rustly/plan.test.ts`

**Interfaces:**
- Consumes: `Backbone` (Task 1), `Db` (Task 2).
- Produces:
  ```ts
  type Lesson = { id: string; title: string; goal: string; concepts: string[]; exercise: string; minutes: number; kind: "core" | "remedial" | "stretch" }
  type PlanModule = { moduleId: string; detail: "lessons" | "outline"; lessons: Lesson[]; outline?: string }
  type Plan = { learner: { background: string; goals: string; hoursPerWeek: number }; modules: PlanModule[] }
  validatePlan(plan: Plan, backbone: Backbone): string[]        // [] when valid
  savePlanVersion(db, userId, plan, reason): Promise<number>    // validates first; throws on violations; returns new version
  getCurrentPlan(db, userId): Promise<{ version: number; plan: Plan } | null>
  currentPosition(db, userId): Promise<{ moduleId: string; lesson: Lesson } | null>   // first lesson in plan order whose lesson_progress isn't 'done'
  completeLesson(db, userId, lessonId): Promise<void>
  ```
- [ ] **Step 1: Write failing tests** (with a small valid plan fixture built from the real backbone): valid plan → `[]`; plan missing module `ownership-borrowing` → message containing `"ownership-borrowing"`; modules out of backbone order → contains `"order"`; a `lessons` module whose lessons don't cover a required concept → names the concept; lesson concept id not in that module → `"unknown concept"`; first plan rule: modules 1–3 must be `"lessons"` with ≥ 1 lesson each → violation otherwise; lesson ids not unique → violation. `savePlanVersion` twice → versions 1 and 2, `getCurrentPlan` returns 2; invalid plan → throws and writes nothing. `currentPosition` → first lesson; after `completeLesson` on it → second lesson; all done → `null`.
- [ ] **Step 2:** `pnpm test` → FAIL.
- [ ] **Step 3:** Implement (zod schema for `Plan`, reused in Task 9 as the tool input schema).
- [ ] **Step 4:** `pnpm test` → PASS.
- [ ] **Step 5:** Commit `feat(rustly): learner plans checked against the backbone`.

### Task 7: Progress store: attempts and learner notes

**Files:**
- Create: `lib/rustly/store.ts`
- Test: `lib/rustly/store.test.ts`

**Interfaces:**
- Produces:
  ```ts
  saveAttempt(db, userId, { lessonId: string | null; result: CargoResult; raw: string }): Promise<string>
  recentAttempts(db, userId, limit = 5): Promise<{ lessonId: string | null; status: string; createdAt: Date; codes: string[] }[]>
  listNotes(db, userId): Promise<{ id: string; text: string }[]>
  addNote(db, userId, text: string): Promise<string>      // trims; max 280 chars; ignores exact duplicates
  deleteNote(db, userId, id: string): Promise<void>
  getProgress(db, userId): Promise<{ position: Awaited<ReturnType<typeof currentPosition>>; lessonsDone: number; lessonsTotal: number; recent: ...; }>
  ```
- [ ] **Step 1: Write failing tests**: attempt saved from the move-error fixture shows in `recentAttempts` with `codes ["E0382"]`, `status "compile_error"`; user B can't see user A's attempts or notes; `addNote` twice with same text → one note; 281-char note → throws; `deleteNote` of another user's note does nothing; `getProgress` counts done lessons against the current plan.
- [ ] **Step 2:** `pnpm test` → FAIL. **Step 3:** Implement. **Step 4:** `pnpm test` → PASS.
- [ ] **Step 5:** Commit `feat(rustly): attempts, learner notes and progress`.

### Task 8: Chat threads that persist

**Files:**
- Modify: `lib/rustly/store.ts`
- Test: `lib/rustly/threads.test.ts`

**Interfaces:**
- Produces:
  ```ts
  getOrCreateThread(db, userId, moduleId: string): Promise<{ id: string }>
  loadMessages(db, threadId): Promise<UIMessage[]>               // by position
  saveMessages(db, threadId, messages: UIMessage[]): Promise<void> // upsert by message id, keeps order
  ```
- [ ] **Step 1: Write failing tests**: same `(user, module)` twice → same thread id; save 3 messages, load → same ids and order; save again with the last message changed (tool part state `approval-requested` → `output-available`) → updated in place, still 3; another user's `getOrCreateThread` for the same module → different id.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat(rustly): one saved chat thread per module`.

### Task 9: The tutor agent and its route

**Files:**
- Create: `lib/rustly/tutor/prompt.ts`, `lib/rustly/tutor/tools.ts`, `lib/rustly/tutor/agent.ts`, `app/api/rustly/tutor/route.ts`
- Test: `lib/rustly/tutor/tools.test.ts`, `lib/rustly/tutor/agent.test.ts`
- Modify: `package.json` (deps `ai`, `@ai-sdk/react`)

**Interfaces:**
- Consumes: everything above.
- Produces:
  ```ts
  type TutorContext = { db: Db; userId: string; moduleId: string }
  tutorTools(ctx: TutorContext): {
    getProgress, getLearnerNotes, saveLearnerNote, searchCurriculum, explainErrorCode,
    parseCargoOutput, draftPlan, completeLesson
  }
  buildSystemPrompt(input: { backbone: Backbone; plan: Plan | null; position: ...; notes: string[]; recent: ... }): string
  pickModel(lastUserText: string): "anthropic/claude-sonnet-5-5" | "anthropic/claude-haiku-5-5"
  createTutor(ctx: TutorContext, opts: { model: string | LanguageModel; system: string }): ToolLoopAgent
  type TutorUIMessage = InferAgentUIMessage<ReturnType<typeof createTutor>>
  POST /api/rustly/tutor  body { moduleId: string; messages: TutorUIMessage[] }  → UI message stream
  ```
  Tool behaviour:
  - `parseCargoOutput({ text })` → runs Task 5 parser, saves an attempt against the current lesson, returns the `CargoResult` (diagnostics capped at 5).
  - `explainErrorCode({ code })` → `lookupErrorCode`; null → `{ found: false }`.
  - `searchCurriculum({ query })` → `searchCorpus` results plus matching lessons from the learner's plan.
  - `draftPlan({ plan, reason })` with `needsApproval: true`. Its input is validated with `validatePlan` **before** the approval card, using AI SDK's function form `needsApproval: async ({ plan }) => validatePlan(plan, backbone).length === 0`, so an invalid plan skips approval and `execute` returns `{ saved: false, violations }` to the model; a valid one asks the learner, and on approval `execute` calls `savePlanVersion` and returns `{ saved: true, version }`.
  - `completeLesson({ lessonId, evidence })` → only for a lesson in the current plan; marks it done; returns the next position.
  - `saveLearnerNote({ text })`, `getLearnerNotes()`, `getProgress()` → Task 7.
  Prompt: one system prompt that states the role (patient Rust tutor for an experienced TypeScript/React engineer unless the plan says otherwise), the answer policy, the modes (Onboarding when there is no plan: ask background, goals, hours per week — one question at a time, ≤ 4 questions — then call `draftPlan`; Teach: explain the current lesson's concept with a short example, then give an inline exercise as code to type and run, ask for pasted output; Setup doctor: when output is `kind "toolchain"`, ask for `rustc --version`, `cargo --version`, `rustup show` and walk through fixes; Explain error: call `parseCargoOutput` on pasted output and `explainErrorCode` for each code, explain in plain words tied to their code, ask a guiding question before suggesting a fix; Free ask), plus the context (current position, notes, last 5 attempts). Use `cacheControl`/provider prompt caching on the system prompt.
  Route: `requireUser()`; `moduleId` must be a backbone module id (400 otherwise); `overCap` → save the user message, append an assistant message with `CAP_MESSAGE`, return it as a stream with no model call; else `agent.respond`/`createAgentUIStreamResponse` with `stopWhen: stepCountIs(8)`, `onFinish` → `saveMessages` + `recordSpend` from `usage` (and gateway cost metadata when present). Input text in the latest user message capped at 40,000 chars.

- [ ] **Step 1: Write failing tool tests** (test db, real backbone): `parseCargoOutput` saves an attempt; `explainErrorCode("E0382")` found; `draftPlan.needsApproval` resolves `false` for a plan missing a module and `true` for a valid one; `draftPlan.execute` with an invalid plan returns `{ saved:false, violations:[…] }` and writes no `plan_version`; with a valid plan returns `{ saved:true, version:1 }`; `completeLesson` with a lesson id not in the plan returns an error object, not a throw; `pickModel("error[E0382]: borrow of moved value")` → haiku, `pickModel("what is a trait?")` → sonnet.
- [ ] **Step 2: Write failing agent test** using `MockLanguageModelV3` from `ai/test`: the model first emits a `parseCargoOutput` tool call with the move-error fixture, then text; the agent result includes the tool result with `status "compile_error"` and the attempt is in the db. Route test: with `overCap` forced true, POST returns the cap message and the mock model's `doGenerate`/`doStream` was never called; an unknown `moduleId` → 400; signed out → 401.
- [ ] **Step 3:** `pnpm add ai @ai-sdk/react && pnpm test` → FAIL.
- [ ] **Step 4:** Implement prompt, tools, agent, route.
- [ ] **Step 5:** `pnpm test` → PASS; `npx tsc --noEmit`; `npx eslint lib/rustly app/api/rustly`.
- [ ] **Step 6:** Commit `feat(rustly): tutor agent with tools, spend cap and saved threads`.

### Task 10: The `/rustly` pages

**Files:**
- Create: `app/rustly/layout.tsx`, `app/rustly/rustly.css`, `app/rustly/page.tsx`, `app/rustly/signin/page.tsx`, `app/rustly/learn/[module]/page.tsx`, `components/rustly/Chat.tsx`, `components/rustly/MessageView.tsx`, `components/rustly/ToolCard.tsx`, `components/rustly/PlanCard.tsx`, `components/rustly/Rail.tsx`, `components/rustly/Composer.tsx`
- Modify: none outside these (the root layout stays as is; `/rustly` overrides fonts locally)

**Interfaces:**
- Consumes: `requireUser`/`getUser`, `authClient`, `getCurrentPlan`, `currentPosition`, `getProgress`, `overCap`, `getOrCreateThread`/`loadMessages`, `TutorUIMessage`, `Mascot` (`components/mascot/Mascot.tsx`, states `idle | listening | thinking | talking | happy | puzzled | proud | sleepy`).
- Produces: pages only.

Behaviour:
- `layout.tsx`: loads Instrument Serif and Geist Mono with `next/font/google` as `--font-display` and `--font-mono` on a wrapper div (overrides the root JetBrains Mono and `font-mono`; body text uses Geist via `font-sans`); sets the graphite tokens from Global Constraints and `--brand-primary` to the accent, light and dark via the existing `next-themes` class.
- `signin/page.tsx`: "Sign in with GitHub" button (`authClient.signIn.social({ provider:"github", callbackURL:"/rustly" })`); with `?error=invite-only` shows "This tutor is invite-only for now."
- `page.tsx` (dashboard): `requireUser()`. No plan → mascot + "Let's plan your course" → link to `/rustly/learn/getting-started` (onboarding happens in that thread). With a plan → current lesson card ("Continue: <lesson title>", module, minutes), the 10 backbone modules as a list with lessons done / total (outline modules show "Planned later"), today's spend vs cap.
- `learn/[module]/page.tsx`: server component loads the thread's messages and passes them as `initialMessages` to `Chat`; 404 for an unknown module id. Layout: chat column + right `Rail` (large mascot, current lesson, spend today, notes list with delete).
- `Chat.tsx`: `useChat<TutorUIMessage>({ transport: new DefaultChatTransport({ api: "/api/rustly/tutor", body: { moduleId } }), messages: initial })`; `addToolApprovalResponse` for plan cards; mascot state: typing → `listening`, submitted → `thinking`, streaming → `talking`, last `parseCargoOutput` result `pass` → `happy` (1.2 s), `compile_error`/`fail` → `puzzled`, `completeLesson` → `proud`, no message in 2+ days → `sleepy`, else `idle`.
- `ToolCard.tsx`: one compact card per tool part — tests "2/3 passed", error "E0382 · borrow of moved value · src/main.rs:5", "Saved a note", "Lesson done"; error-red only for failures.
- `PlanCard.tsx`: for `draftPlan` in `approval-requested`: modules 1–3 with their lessons (title, minutes), modules 4–10 as one-line outlines, the reason, buttons "Start with this plan" / "Change something" (decline → the model is told and asks what to change).
- `Composer.tsx`: textarea; pasted text with `error[`, `test result:` or `Compiling ` is shown as a monospace block in the message; Enter sends, Shift+Enter newline; disabled while streaming.

- [ ] **Step 1:** Implement the pages and components.
- [ ] **Step 2:** `npx tsc --noEmit` and `npx eslint app/rustly components/rustly` → clean.
- [ ] **Step 3: Browser check** (dev server, local PGlite, `RUSTLY_ALLOWED_EMAILS` set to the owner's GitHub email, real GitHub OAuth app with callback `http://localhost:3000/api/auth/callback/github`, `AI_GATEWAY_API_KEY` set): sign in → dashboard shows "Let's plan your course" → onboarding asks ≤ 4 questions → plan card appears → "Start with this plan" → dashboard shows "Continue: <first lesson>" → in the lesson, paste `lib/rustly/__fixtures__/move-error.txt` → error card shows E0382 and the mascot goes puzzled → reload the page: thread intact. Screenshot light and dark.
- [ ] **Step 4: Cap check:** set `RUSTLY_DAILY_CAP_USD=0` and send a message → the cap reply appears, the message is kept after reload.
- [ ] **Step 5: Invite-only check:** sign in with a second GitHub account not on the list → invite-only message; `user` table has one row.
- [ ] **Step 6:** Commit `feat(rustly): dashboard, sign-in and the lesson chat`.

### Task 11: Production setup and handover

**Files:**
- Create: `docs/rustly-setup.md`
- Modify: `vercel.json` only if a function timeout is needed for `/api/rustly/tutor` (set `maxDuration` 60 in the route instead if possible)

- [ ] **Step 1:** Write `docs/rustly-setup.md`: create the Neon database from the Vercel Marketplace (sets `DATABASE_URL`), run `npx drizzle-kit migrate` against it, create a GitHub OAuth app (homepage `https://haridalavai.me/rustly`, callback `https://haridalavai.me/api/auth/callback/github`), set `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `RUSTLY_ALLOWED_EMAILS`, `AI_GATEWAY_API_KEY` (or rely on Vercel OIDC), optional `RUSTLY_DAILY_CAP_USD`; how to add someone to the list.
- [ ] **Step 2:** `pnpm test`, `npx tsc --noEmit`, `pnpm build` → all pass.
- [ ] **Step 3:** Commit `docs(rustly): production setup`.
