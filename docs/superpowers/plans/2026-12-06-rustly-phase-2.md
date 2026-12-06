# Rustly Phase 2 Implementation Plan — guided, adaptive course

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rustly evolves the learner's plan from their struggles (with approval), hands out real exercises as downloadable cargo projects verified on the Rust Playground, runs a hint ladder, and tracks XP, levels and a streak on a new dashboard.

**Architecture:** New tutor tools (`proposePlanChange`, `createExercise`, `revealHint`, `recordResult`) in `lib/rustly/tutor/tools.ts`, each backed by a small focused module in `lib/rustly/` (plan-change, exercises, playground, hints, xp, streak). New tables via Drizzle migrations. New UI cards render inside the AI Elements chat (Tool/Confirmation). Two new pages: plan history and an extended dashboard. An authenticated zip route serves exercises.

**Tech Stack:** Next.js 16 App Router, AI SDK 7 (`ToolLoopAgent`, `toolApproval`), Drizzle + Neon/PGlite (no `db.transaction` — Neon HTTP), Vitest (node env, `renderToStaticMarkup` for components), `fflate` for zips, Rust Playground execute API.

**Spec:** `docs/superpowers/specs/2026-12-05-rustly-design.md` — sections "The tutor agent" (tool table), "Exercises", "Curriculum", "Game layer", "Phases → 2".

## Global Constraints

- Owner asked to "complete all phases" (2026-12-06); Phase 3 gets its own plan after this one.
- Never `db.transaction` (Neon HTTP). Multi-row writes are single statements or idempotent sequences.
- Every new table has `user_id` and every query is scoped by it; every new route/server action checks `getUser()` (401/redirect otherwise). Guests never reach any of it.
- Migrations: edit `lib/rustly/db/schema.ts`, run `pnpm db:generate`, commit the generated `drizzle/` files.
- Tool approval uses agent-level `toolApproval` (see `draftPlanApproval`), not tool-level `needsApproval`.
- The hidden exercise solution never reaches the browser or the chat history: not in tool outputs, not in streamed tool inputs, not in saved messages.
- XP (spec, verbatim): check question +10, exercise +25, boss +150, first-submit bonus +10, −50% if the final hint was revealed; a revealed solution ("show me the solution") skips XP for that exercise. Levels ~1.4× each: names start "Rookie Crab", end "Borrow Checker Whisperer" → "Ferris Knight".
- Streak (spec): one passed exercise a day; up to 2 freezes (1 earned per 7-day streak).
- Plan change rules (spec): may add a lesson (remedial/stretch) inside a module, reorder lessons within a module, shorten or skip a lesson with evidence, expand an outline module into lessons; may not drop a required concept, reorder modules, or skip a boss. Rule-breaking proposals are rejected by code before they're shown. A declined proposal is not re-proposed for 7 days.
- Look: existing Rustly tokens/fonts; AI Elements components for cards; light + dark; 390px.
- Never modify, move, delete or print `.env.local`. Verify with `pnpm test`, `npx tsc --noEmit`, `npx eslint components/rustly lib/rustly app/rustly app/api/rustly`, `pnpm build`.

## Review Focus

1. A proposal that removes a lesson the learner already completed, or drops the only lesson covering a required concept → rejected with violations, never shown (Task 1).
2. Hidden solution leaking via the streamed `tool-input-*` chunks or the saved message parts of `createExercise` (Task 2).
3. Exercise download by another user / signed-out / expired or tampered token → 401/404, no zip (Task 2).
4. `recordResult` called twice for the same exercise (retry, regenerate) → XP awarded once (Task 4).
5. Streak across a timezone day boundary and with a one-day gap when a freeze is available → streak kept, freeze consumed; days counted in UTC (Task 4).

---

### Task 1: Plan changes (`proposePlanChange`), signals, plan history

**Files:**
- Create: `lib/rustly/plan-change.ts`, `lib/rustly/plan-change.test.ts`, `components/rustly/PlanChangeCard.tsx`, `app/rustly/plan/page.tsx`
- Modify: `lib/rustly/plan.ts` (export a `validatePlan(plan, backbone, { first: boolean })` option: the "modules 1-3 must be detailed" rule applies only when `first`), `lib/rustly/tutor/tools.ts` (+ `proposePlanChange`, `planChangeApproval`), `lib/rustly/tutor/agent.ts` (toolApproval entry), `lib/rustly/tutor/prompt.ts` (signals section + mode line), `app/api/rustly/tutor/route.ts` (signals into prompt; record declines), `components/rustly/MessageView.tsx` (render the card), `lib/rustly/db/schema.ts` (no new table: reuse `planProposal`; add index on `(user_id, status)` if useful)

**Interfaces — Produces:**
```ts
type PlanDiffItem =
  | { kind: "added"; moduleId: string; lesson: Lesson }
  | { kind: "removed"; moduleId: string; lesson: Lesson }
  | { kind: "reordered"; moduleId: string; before: string[]; after: string[] }  // lesson ids
  | { kind: "changed"; moduleId: string; before: Lesson; after: Lesson }      // minutes/goal/exercise/kind edits
  | { kind: "expanded"; moduleId: string; lessons: Lesson[] }                 // outline → lessons
diffPlans(before: Plan, after: Plan): PlanDiffItem[]
validatePlanChange(before: Plan, after: Plan, ctx: { backbone: Backbone; completedLessonIds: string[] }): string[]
  // validatePlan(after, {first:false}) + no completed lesson removed + required concepts still covered in detailed modules + learner block unchanged + at least one diff item
changeKey(diff: PlanDiffItem[]): string   // stable key for "same change" (sorted kind:moduleId:lessonId list)
recentlyDeclined(db, userId, key, now = new Date()): Promise<boolean>   // planProposal status "declined", payload.key === key, within 7 days
recordDeclined(db, userId, { key, diff, reason, trigger }): Promise<void>
planSignals(db, userId): Promise<string[]>   // e.g. 'E0382 seen 3 times on lesson "ownership-2"', '2 clean first-try passes in a row on lesson "x"'
```
Tool `proposePlanChange` input `{ plan: PlanSchema, reason: string (one line), trigger: "repeated-error"|"clean-passes"|"failed-boss"|"fading"|"learner-asked" }`. `planChangeApproval`: violations or recently declined → `undefined` (runs, execute returns `{ saved:false, violations }` / `{ saved:false, declinedRecently:true }`); otherwise `"user-approval"`. Execute (after approval): `savePlanVersion` with reason, insert planProposal row `accepted` with `{ key, diff }` payload, return `{ saved:true, version, diff }`.
Declines: in the route, an incoming assistant message whose `tool-proposePlanChange` part has `approval.approved === false` → `recordDeclined` (idempotent per toolCallId).
Card: Confirmation with "Accept change" / "Keep my plan"; body lists diff items grouped by module with one-line reason on top. Answered states mirror the plan card (accepted → "Plan updated · version N"; declined → "Kept your plan").
Plan history page `/rustly/plan` (signed in only; guests → `/rustly/signin`): versions newest first: version number, date, reason, and the diff from the previous version rendered as a short list. Linked from the dashboard.
Prompt: add "Adapt plan" mode — call proposePlanChange only for a listed signal or when the learner asks; one proposal at a time.

- [ ] **Step 1: Failing tests** (`plan-change.test.ts`, with a fixture plan built from the backbone): diffPlans finds added/removed/reordered/changed/expanded; validatePlanChange rejects removing a completed lesson, dropping the last lesson covering a required concept, reordering modules, changing `learner`, and an empty change; accepts adding a remedial lesson and expanding module 5's outline; changeKey is order-independent; recentlyDeclined true within 7 days and false after; planSignals reports an error code seen 3× on the same lesson and 2 clean passes in a row (seed `attempt` rows). Tools test: approval undefined for violations, "user-approval" for a valid change; execute saves a version and an accepted proposal. Route test: denial in incoming message records one declined proposal (twice → still one). Component test: card renders diff and both buttons.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** all checks + `pnpm build`. **Step 5:** Commit `feat(rustly): Rustly proposes plan changes from your progress, with plan history`.

### Task 2: Exercises (`createExercise`), Playground check, zip download

**Files:**
- Create: `lib/rustly/exercises.ts`, `lib/rustly/exercises.test.ts`, `lib/rustly/playground.ts`, `lib/rustly/playground.test.ts`, `lib/rustly/tutor/redact.ts`, `lib/rustly/tutor/redact.test.ts`, `components/rustly/ExerciseCard.tsx`, `app/api/rustly/exercises/[id]/download/route.ts` (+ test), `app/api/rustly/exercises/[id]/command/route.ts`
- Modify: `lib/rustly/db/schema.ts` (+ `exercise` table), tools/agent/prompt/route, `MessageView.tsx`, `package.json` (`fflate`)

**Decided (Claude's call, recorded):** createExercise verifies before anything is shown and needs no approval click: a broken exercise is handed back to the model to fix; the card itself is the preview and downloading is the learner's opt-in. (The spec's "preview, learner clicks before it's saved" is met by the card + download.)

**Interfaces — Produces:**
```ts
// table exercise: id, user_id, lesson_id (nullable), slug, title, kind ("fix"|"implement"|"predict"|"refactor"|"boss"), number (int, per user, 1..), files jsonb {"Cargo.toml","README.md","src/lib.rs","tests/check.rs"}, solution text, hints jsonb string[3], verification ("verified"|"unverified"), created_at
ExerciseInput = { lessonId?: string; slug: string /* kebab, ≤40 */; title: string; kind; readme: string; starter: string /* src/lib.rs with todo!() */; tests: string /* tests/check.rs using `use exercise::*;` */; hints: [string,string,string]; solution: string }
buildFiles(input): Record<string,string>   // Cargo.toml: [package] name="exercise" version="0.1.0" edition="2021", no deps
saveExercise(db, userId, input, verification): Promise<{ id; number; dir: string /* e.g. "04-ownership-moves" (number padded 2 + slug) */ }>
getExercise(db, userId, id): Promise<ExerciseRow | null>
zipExercise(files): Uint8Array   // fflate zipSync, files under "<dir>/"
signDownload(id, userId, now = Date.now()): string; verifyDownload(id, token, now = Date.now()): { userId } | null   // HMAC-SHA256 with BETTER_AUTH_SECRET, 1h expiry, constant-time compare
shellCommand(dir, url): string   // mkdir -p ~/rustly/exercises/<dir> && cd ~/rustly/exercises/<dir> && curl -fsSL '<url>' -o ex.zip && unzip -oq ex.zip && rm ex.zip
// playground.ts
playgroundCode(solution, tests): string   // solution + "\n#[cfg(test)]\nmod check {\n    use super::*;\n" + tests minus `use exercise::...;` lines + "\n}\n"
verifySolution(solution, tests, fetchImpl = fetch): Promise<{ status: "verified"|"failed"|"unverified"; output?: string /* ≤2,000 chars */ }>
  // POST https://play.rust-lang.org/execute {channel:"stable",mode:"debug",edition:"2021",crateType:"lib",tests:true,code,backtrace:false}, 20 s timeout; verified when success && /test result: ok/; failed when it ran but didn't pass; unverified on network error/timeout/5xx
// redact.ts
redactExerciseStream(): TransformStream<UIMessageChunk, UIMessageChunk>   // drops tool-input-delta for createExercise calls; replaces input.solution with "[hidden]" in tool-input-available
redactExerciseParts(messages: TutorUIMessage[]): TutorUIMessage[]         // same for saved/loaded messages
```
Tool `createExercise` (no approval): verifySolution → "failed" ⇒ `{ saved:false, problem: output }`; else save ⇒ `{ saved:true, id, number, dir, title, kind, verification, files: ["Cargo.toml","README.md","src/lib.rs","tests/check.rs"] }` (no solution, no hints). Route pipes the agent stream through `redactExerciseStream()` and saves `redactExerciseParts(final)`.
Download route: GET; access if `getUser()` owns it, or `?t=` verifies for that exercise; returns `application/zip`, `content-disposition: attachment; filename="<dir>.zip"`; 404 for unknown/other user's id (don't reveal existence). Command route: GET (session only) → `{ command }` with a fresh signed URL (base from `BETTER_AUTH_URL`).
Card: title, kind, "Verified on the Rust Playground" or "Not verified (Playground unavailable)", README rendered (safe Markdown), Download zip link, "Copy command" button (fetches command route), then "Run `cargo test` and paste the output here."
Prompt: Exercise mode — after teaching a concept, create one exercise for the current lesson; std only; starter compiles with `todo!()`; tests in `tests/check.rs` with `use exercise::*;`; 3 hints from gentle to near-answer; never paste the solution unless the learner types "show me the solution".

- [ ] **Step 1: Failing tests:** buildFiles Cargo.toml exact; playgroundCode strips `use exercise::*;` and wraps tests; verifySolution with a stubbed fetch → verified / failed / unverified (throw, timeout via AbortSignal, 503); sign/verify round-trip, tamper, wrong id, expired; zip contains 4 files under the dir; redactExerciseStream drops deltas and hides solution (feed chunks); redactExerciseParts hides solution in a stored part; download route: owner 200 zip, other user 404, signed-out without token 401, valid token 200, expired token 401; tool: failed verification returns problem and saves nothing; success output has no `solution`/`hints` keys; route test: streamed body and saved messages never contain the solution string.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** checks + build. **Step 5:** Commit `feat(rustly): real exercises as cargo projects, verified on the Rust Playground`.

### Task 3: Hint ladder (`revealHint`)

**Files:** Create `lib/rustly/hints.ts`, `lib/rustly/hints.test.ts`, `components/rustly/HintCard.tsx`; Modify schema (+ `hint_event`: id, user_id, exercise_id, level 1..3, created_at, unique (exercise_id, level)), tools/agent (toolApproval for revealHint), prompt (Hint ladder mode), `MessageView.tsx`.

**Interfaces — Produces:**
```ts
nextHintLevel(db, userId, exerciseId): Promise<1|2|3|null>   // null when all 3 revealed
revealHint(db, userId, exerciseId): Promise<{ level: 1|2|3; text: string; finalHint: boolean } | { done: true } | { error: string }>
hintLevelsUsed(db, userId, exerciseId): Promise<number>
revealHintApproval(ctx) => ({ exerciseId }) => Promise<"user-approval" | undefined>   // "user-approval" only when the next level is 3
```
Card: "Hint N of 3" + text; the level-3 approval reads "The last hint costs half this exercise's XP." with "Show the last hint" / "Not yet".
- [ ] **Step 1: Failing tests:** levels go 1→2→3→done; other user's exercise → error; approval only at level 3; duplicate reveal of same level is idempotent (unique index); card renders. **Step 2–4.** **Step 5:** Commit `feat(rustly): hint ladder with a costly last hint`.

### Task 4: Results, XP, levels, streak (`recordResult`)

**Files:** Create `lib/rustly/xp.ts`, `lib/rustly/xp.test.ts`, `lib/rustly/streak.ts`, `lib/rustly/streak.test.ts`; Modify schema (+ `xp_event`: id, user_id, amount int, reason text, ref text (e.g. "exercise:<id>" | "check:<lessonId>:<n>"), created_at, unique (user_id, ref)), tools (+ `recordResult`), prompt, `components/rustly/ToolCard.tsx` (friendly line "+35 XP · exercise passed first try").

**Interfaces — Produces:**
```ts
LEVELS: string[]   // ["Rookie Crab","Hatchling","Shell Scout","Cargo Cadet","Match Maker","Trait Tamer","Borrow Checker Whisperer","Ferris Knight"]
levelFor(totalXp: number): { level: number; name: string; floor: number; next: number | null }   // L1 at 0, L2 at 100, each next threshold gap ×1.4 (rounded to 10)
xpFor(result: { kind: "check"|"exercise"|"boss"; passed: boolean; firstTry: boolean; finalHintUsed: boolean; solutionShown: boolean }): number
awardXp(db, userId, { amount, reason, ref }): Promise<{ awarded: boolean }>   // insert … on conflict (user_id, ref) do nothing
totalXp(db, userId): Promise<number>
passDays(db, userId): Promise<string[]>   // distinct UTC yyyy-mm-dd with a passed exercise/boss xp_event
computeStreak(days: string[], today: string): { current: number; best: number; freezes: number; usedFreezeOn: string[] }
  // walk days ascending; consecutive day +1; a gap of exactly one missed day consumes a freeze if available; bigger gap resets; earn 1 freeze per 7 consecutive (max 2); "current" counts through today or yesterday
```
Tool `recordResult` input `{ kind, passed, firstTry, exerciseId?, lessonId?, evidence, solutionShown }` → computes final-hint use from `hint_event`, `xpFor`, `awardXp` with ref `exercise:<id>` (or `check:<lessonId>:<short hash of evidence>`), returns `{ xp, awarded, total, level, streak }`.
- [ ] **Step 1: Failing tests:** xpFor table (check 10; exercise 25 +10 first try; boss 150 +10; final hint halves (35→17, round down); solutionShown 0; failed 0); levelFor thresholds (0→L1, 99→L1, 100→L2, next gap 140 → L3 at 240, …), last level `next: null`; awardXp idempotent per ref; computeStreak cases (3 straight days; one-day gap with a freeze earned after 7 days; gap without freeze resets; max 2 freezes; current 0 if last pass before yesterday); recordResult twice → one award. **Step 2–4.** **Step 5:** Commit `feat(rustly): XP, levels and streak from your results`.

### Task 5: Dashboard

**Files:** Modify `app/rustly/page.tsx` (signed-in dashboard), `components/rustly/Rail.tsx` (+ level and XP bar), create `components/rustly/XpBar.tsx`, `components/rustly/StreakChip.tsx`, `components/rustly/Dashboard.test.tsx`.

Dashboard (signed in, with a plan): mascot; level name + XP bar (floor→next), streak chip ("🔥" not allowed — use text "5-day streak · 1 freeze"); Continue button to the current lesson's module; modules list with lessons done/total and boss title; recent exercises (last 5: number, title, verification, link to download); link "Plan history". No-plan state unchanged. Guest view unchanged.
- [ ] **Step 1: Failing tests** (render with seeded data via pure props components): XpBar shows level name, numbers and a meter width; StreakChip text for 0/1/5 days and freezes; dashboard module rows show done/total. **Step 2–4** + visual check: static-render fixtures screenshot light/dark/390px with Playwright from `/private/tmp/claude-501/s/908340268489/scratchpad/stickerkit` (chromium executablePath `$HOME/Library/Caches/ms-playwright/chromium_headless_shell-1254/chrome-headless-shell-mac-arm64/chrome-headless-shell`), scripts in the scratchpad only. **Step 5:** Commit `feat(rustly): dashboard with level, streak and exercises`.
