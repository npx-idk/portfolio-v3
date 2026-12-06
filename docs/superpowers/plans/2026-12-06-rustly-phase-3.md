# Rustly Phase 3 Implementation Plan: mastery and polish

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rustly tracks how well each concept is known and how that fades over time. It runs review sessions that bring fading concepts back, draws a skill map, awards badges, reviews the learner's code, lets the learner manage their notes, and offers a token-authenticated API for a future `rf` CLI.

**Architecture:**
- Mastery is derived, not stored. A pure function turns evidence events (passed exercises and bosses, check answers, review answers) into a 0–100% score per concept, with spaced-repetition decay.
- The only new stored data:
  - `review_event`, for review answers;
  - `code_review`, for code-review results;
  - `cli_token`, for CLI access.
- New tutor tools: `startReview`, `recordReview` and `recordCodeReview`.
- New pages:
  - `/rustly/map`, the skill map;
  - `/rustly/settings`, for CLI tokens.
- New routes under `/api/rustly/cli/*`.

**Tech Stack:** the same as Phase 2: Next.js 16, AI SDK 7, Drizzle on Neon/PGlite (no `db.transaction`) and Vitest.

**Spec:** `docs/superpowers/specs/2026-12-05-rustly-design.md`. Relevant sections: "Game layer", "Look" (meaning carried by fill), "Phases → 3", "Storage" and "Exercises" (`attempt.source` cli).

## Global Constraints

- **Scope:** the owner asked to "complete all phases" on 2026-12-06. This plan follows Phase 2 (branch `feat/rustly`).
- **Phase 3 definition, verbatim from the spec:** "mastery decay, review sets, skill map, badges, learner notes UI, Code review mode; API endpoints for the `rf` CLI (token per user). *Done when* reviews keep earlier modules above 70%."
- **Look (spec):**
  - **Fill states:** meaning is carried by how full the accent is. Mastered = solid, fading = 50%, started = 15% fill + outline, new = outline, locked = dashed.
  - **Colour:** graphite accent only; compiler red only for errors.
  - **Modes and width:** light and dark; usable at 390px.
- **Skill map (spec):** regions per module. Nodes light at ≥ 80%. A region unlocks when its boss is beaten. It draws from the backbone (regions and required concepts) plus the plan's extra lessons as small side nodes.
- **Badges (spec):** a fixed list: "First compile", "Zero clones", "Clippy clean", "7-day streak".
- **Data and access rules:**
  - Never use `db.transaction`.
  - Every table has a `user_id` and every query is scoped by it.
  - Session routes check `getUser()`.
  - CLI routes accept only a valid bearer token and never a session cookie.
  - Guests never reach any of it.
- **Migrations:** edit `schema.ts`, run `pnpm db:generate`, and commit the files under `drizzle/`.
- **Tool approval:** stays agent-level `toolApproval`.
- **Secrets:**
  - Never modify, print or move `.env.local`.
  - CLI tokens are shown once and stored only as SHA-256 hashes.
- **Verify with:**
  - `pnpm test`
  - `npx tsc --noEmit`
  - `npx eslint components/rustly lib/rustly app/rustly app/api/rustly`
  - `pnpm build`

## Decided (Claude's calls; recorded so the owner can overrule)

- **Mastery is derived on read.** There is no `concept_mastery` table, which keeps the numbers in step with the evidence for free. The spec lists that table, but nothing reads it outside this feature.
- **Mastery formula:**
  - **Evidence.** Each event credits every concept of its lesson. A boss credits every required concept of its module. Event weights:
    - exercise passed first try: 1.0
    - exercise passed: 0.8
    - exercise with the final hint used: 0.5
    - exercise with the solution shown: 0.2
    - check answer: 0.4
    - boss: 1.0
    - review correct: 0.6
    - review wrong: −0.3
  - **Strength** = the evidence weights clamped to [0, 1], with diminishing returns: `1 − Π(1 − w)` over the positive weights, then the negatives are subtracted.
  - **Half-life** = 7 days × 2^(number of correct reviews made at least 1 day after the previous evidence).
  - **Mastery** = strength × 0.5^(days since the last positive evidence / half-life), as an integer percent.
- **Mastery states:**
  - mastered ≥ 80
  - fading: the concept was once ≥ 80 (peak strength ≥ 0.8) and is now < 80
  - started: > 0
  - new: 0
  - locked: the module's region is locked
- **Module mastery** = the mean over its required concepts.
- **Review sets:**
  - The tutor calls `startReview` to get up to 5 concepts from unlocked modules, most faded first. It asks one question per concept and calls `recordReview` for each answer.
  - At most one `review_event` counts per concept per UTC day. Later ones are stored but don't change the half-life.
  - Reviews are judged by the model, like checks. The daily cap is what limits them.
  - Reviews earn no XP, because the spec's XP table has no review row.
- **"Zero clones" badge:**
  - Code review mode's `recordCodeReview({ exerciseId?, code })` counts `.clone()` occurrences on the server and stores them.
  - The badge is earned when a code review for an exercise in module 4 or later has 0 clones, and that exercise has a positive XP event.
- **"Clippy clean" badge:** a passing or build-ok attempt whose raw text contains `cargo clippy` or `clippy` and has no `warning:` lines.
- **"First compile" badge:** any attempt whose status isn't `compile_error`.
- **"7-day streak" badge:** `computeStreak(...).best >= 7`.
- **Badges are derived.** There is no table.
- **CLI:**
  - The `cli_token` table has these columns: id, user_id, name, token_hash (unique), created_at, last_used_at, revoked_at.
  - The token format is `rly_` followed by 32 random bytes in base64url.
  - Each user can have up to 5 active tokens.
  - The endpoints are listed under Task 5.

## Review Focus

1. **Mastery decay boundaries:** a concept last seen exactly one half-life ago reads half its strength. A revoked solution's 0.2 weight never pushes a concept to mastered (Task 1).
2. **Review spam:** several `recordReview` calls for one concept on one day extend the half-life only once (Task 2).
3. **Region unlock:** a module whose previous module's boss was never awarded stays locked on the map, even with mastery from stray evidence. Module 1 is always unlocked (Task 3).
4. **CLI auth:**
   - A revoked token, another user's exercise id, a missing token or a session cookie without a token all give 401 or 404.
   - A token is shown once, never retrievable afterwards, and is compared by hash (Task 5).
5. **Notes UI:** an edit to a note over 280 characters is refused with a message. Deleting or editing another user's note id does nothing (Task 4).

---

### Task 1: Mastery model

**Files:**
- Create: `lib/rustly/mastery.ts`, `lib/rustly/mastery.test.ts`
- Modify: `lib/rustly/db/schema.ts` (add `review_event`: id, user_id, concept_id, correct bool, counted bool, created_at, with an index on (user_id, concept_id)), plus the generated migration

**Interfaces it produces:**
```ts
type Evidence = { conceptId: string; weight: number; at: Date; kind: "exercise"|"boss"|"check"|"review" }
evidenceFor(db, userId): Promise<Evidence[]>
  // xp_event: exercise:<id> → that exercise's lesson concepts, from the current plan
  // boss:<moduleId> → the backbone module's required concepts
  // check:<lessonId>:<n> → the lesson's concepts
  // review_event rows where counted
  // weights as in Decided, using the hint/solution facts already on the xp_event reason or amount
type ConceptMastery = { conceptId: string; mastery: number; state: "mastered"|"fading"|"started"|"new"; lastAt: Date|null; halfLifeDays: number }
masteryFrom(evidence: Evidence[], now: Date): Map<string, ConceptMastery>   // pure
conceptMastery(db, userId, now = new Date()): Promise<Map<string, ConceptMastery>>
moduleMastery(map, backbone): Map<moduleId, number>   // mean over required concepts; 0 when none
```

If the existing `xp_event` row can't tell "final hint used" from "solution shown", add a small, explicit column or a reason convention in `xp.ts`. Record which one in the report.

- [ ] **Step 1: Write failing tests (pure `masteryFrom`):**
  - one first-try pass now gives 100 and mastered;
  - the same pass 7 days ago gives 50 and fading;
  - a pass 14 days ago with one correct review 7 days ago (half-life 14) gives about 50;
  - a solution-shown event alone gives 20 and started;
  - an unseen concept gives 0 and new;
  - a wrong review lowers strength but not below 0;
  - two counted correct reviews on the same day double the half-life once.

  Integration tests on PGlite:
  - `evidenceFor` maps an exercise's lesson to its concepts, and a boss to the module's concepts;
  - other users' rows are ignored.
- [ ] **Step 2:** Run the tests; they FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run all the checks.
- [ ] **Step 5:** Commit with the message `feat(rustly): concept mastery with spaced-repetition decay`.

### Task 2: Review sets (`startReview`, `recordReview`) and the fading signal

**Files:**
- Create: `lib/rustly/review.ts` and `lib/rustly/review.test.ts`.
- Modify:
  - `lib/rustly/tutor/tools.ts`, the prompt (add a "Review & quiz" mode), and `lib/rustly/plan-change.ts`. `planSignals` gets a fading signal: a concept below 50% that a later planned lesson depends on, worded `concept "x" has faded to 42%`.
  - `components/rustly/Rail.tsx`: a "Start a review" button when any unlocked concept is due. It sends "Let's do a review." the same way "Start this lesson" does.
  - `ToolCard.tsx`: friendly lines for the new tools.

**Interfaces it produces:**
```ts
dueConcepts(map, backbone, unlockedModuleIds, limit = 5): { conceptId; title; moduleId; mastery }[]   // started or fading and < 80, lowest first
recordReview(db, userId, { conceptId, correct }, now = new Date()): Promise<{ counted: boolean; mastery: number }>
  // counted = no counted row for this concept on this UTC day yet
  // conceptId must be a backbone concept; anything else returns an error
```

Tools:
- `startReview({})` returns `{ concepts }` from `dueConcepts`, or `{ concepts: [], message: "Nothing is due for review." }`.
- `recordReview({ conceptId, correct })` returns the result above.

"Unlocked" uses `unlockedModules` from Task 3. If Task 3 isn't done yet, put `unlockedModules` in `lib/rustly/mastery.ts` now. A module is unlocked when it is module 1, or when the previous module's `boss:<moduleId>` xp_event has amount > 0. Task 3 then reuses it.

- [ ] **Step 1: Write failing tests:**
  - `dueConcepts` orders by mastery and skips new and locked concepts;
  - `recordReview` counts only one review per concept per UTC day, so a second correct review the same day gives `counted:false` and an unchanged half-life;
  - an unknown concept gives an error;
  - the fading signal appears when a dependent planned lesson exists, and not otherwise;
  - the tools wire through;
  - the rail button shows only when something is due.
- [ ] **Steps 2–4:** fail, implement, then run all the checks.
- [ ] **Step 5:** Commit with the message `feat(rustly): review sets that restore fading concepts`.

### Task 3: Skill map and badges

**Files:**
- Create:
  - `app/rustly/map/page.tsx` (signed in only; guests redirect to `/rustly/signin`)
  - `components/rustly/SkillMap.tsx`
  - `components/rustly/ConceptNode.tsx`
  - `lib/rustly/badges.ts` and `lib/rustly/badges.test.ts`
  - `components/rustly/SkillMap.test.tsx`
- Modify:
  - `app/rustly/page.tsx`: add a badges row and a per-module mastery percent in the module list, plus a "Skill map" link next to "Plan history".
  - `lib/rustly/mastery.ts`: `unlockedModules`, if Task 2 didn't add it.

**Interfaces it produces:**
```ts
unlockedModules(db, userId, backbone): Promise<Set<string>>
type Badge = { id: "first-compile"|"zero-clones"|"clippy-clean"|"seven-day-streak"; name: string; earnedAt: Date|null }
badges(db, userId, now = new Date()): Promise<Badge[]>   // all four, in fixed order, earnedAt null when not earned
```

**Map layout:**
- One region per backbone module, in order, labelled "Module N · Title". Each region shows its mastery percent and the boss title.
- Required concepts are `ConceptNode`s whose fill follows the spec's fill states.
- Plan lessons with kind remedial or stretch appear as small side nodes, with the lesson title and an outline style.
- A locked region uses a dashed border and muted text, and reads "Beat the Module N−1 boss to unlock".
- The layout is a vertical list of regions with nodes wrapped in a flex grid, so it works at 390px with no canvas or SVG.
- Each node carries `aria-label` text such as "Ownership and moves, 72%, fading".
- `ConceptNode` takes `{ title; mastery; state: "mastered"|"fading"|"started"|"new"|"locked" }` and renders:
  - mastered: a solid accent background;
  - fading: 50% accent (`color-mix`);
  - started: 15% fill plus an outline;
  - new: an outline;
  - locked: a dashed outline.

**Badges:**
- The `Badge` names are exactly "First compile", "Zero clones", "Clippy clean" and "7-day streak".
- On the dashboard, earned badges are solid and unearned ones are outlined.
- **Zero clones:** if Task 4's `code_review` table doesn't exist yet, return `earnedAt: null`, add a TODO-free comment pointing to Task 4, and Task 4 wires it in.

- [ ] **Step 1: Write failing tests:**
  - `unlockedModules`: module 1 alone; module 2 only after a positive `boss:getting-started` event; a 0-XP boss row doesn't unlock.
  - `badges`:
    - first compile from a build-ok attempt but not from `compile_error`;
    - clippy clean from a raw text containing "cargo clippy" with no `warning:` lines, but not with warnings;
    - a 7-day streak from seven consecutive pass days.
  - The map component renders:
    - each state's class;
    - the locked copy;
    - side nodes;
    - aria labels.
- [ ] **Steps 2–4:** fail, implement, run all the checks. Then do the visual check: render a static fixture to HTML with the built Rustly CSS and screenshot it in light, dark and 390px with Playwright from `/private/tmp/claude-501/s/908340268489/scratchpad/stickerkit` (chromium executablePath `$HOME/Library/Caches/ms-playwright/chromium_headless_shell-1254/chrome-headless-shell-mac-arm64/chrome-headless-shell`). Keep the scripts in the scratchpad only.
- [ ] **Step 5:** Commit with the message `feat(rustly): skill map and badges`.

### Task 4: Code review mode and the learner notes UI

**Files:**
- Create: `lib/rustly/code-review.ts` and `lib/rustly/code-review.test.ts`.
- Modify:
  - `lib/rustly/db/schema.ts`: add `code_review` (id, user_id, exercise_id nullable, clones int, unwraps int, lines int, created_at), plus the migration.
  - tools, prompt ("Code review" mode), `ToolCard.tsx` and `lib/rustly/badges.ts` (wire in "Zero clones").
  - `lib/rustly/store.ts`: `updateNote`.
  - `components/rustly/Rail.tsx`: notes can be added and edited.
  - the learn page server actions.

**Interfaces it produces:**
```ts
analyzeCode(code: string): { clones: number; unwraps: number; lines: number }
  // counts `.clone()` and `.unwrap()` outside line comments and string literals (simple scanner; good enough)
saveCodeReview(db, userId, { exerciseId?: string; code: string }): Promise<{ id; clones; unwraps; lines }>
  // exerciseId, when given, must belong to the user
  // the code itself is NOT stored
updateNote(db, userId, id, text): Promise<{ ok: true } | { ok: false; error: string }>
  // trimmed text, 1–280 characters
  // scoped by user; another user's id returns ok:false "Note not found."
```

- **Tool:** `recordCodeReview({ exerciseId?, code })` returns the analysis and never echoes the code. The prompt's "Code review" mode: when the learner pastes Rust code and asks for a review, call `recordCodeReview`, then review for idiom, ownership (unneeded clones), error handling (unwraps), naming and clippy-style issues, giving at most 5 points in order of importance.
- **Notes UI in the Rail:**
  - an "Add a note" text input (Enter saves, maximum 280 characters, with a live count shown once over 240);
  - each note has an Edit button that turns it into an input, with Save and Cancel;
  - errors are shown inline.
  - Use server actions in the learn page with `getUser()` checks, mirroring the existing `deleteNote` action.

- [ ] **Step 1: Write failing tests:**
  - `analyzeCode`:
    - `x.clone()` in code counts;
    - `// x.clone()` doesn't;
    - `".clone()"` inside a string doesn't;
    - unwraps are counted.
  - `saveCodeReview` refuses another user's exercise and doesn't store code.
  - "Zero clones" is earned only for a module 4+ exercise with a positive XP event and a 0-clone review.
  - `updateNote`: over 280 characters is refused; another user's note is untouched.
  - The Rail renders the add input and the Edit buttons.
- [ ] **Steps 2–4:** fail, implement, then run all the checks.
- [ ] **Step 5:** Commit with the message `feat(rustly): code review mode and editable notes`.

### Task 5: CLI API with per-user tokens

**Files:**
- Create:
  - `lib/rustly/cli-token.ts` and its test
  - `app/rustly/settings/page.tsx` with `components/rustly/CliTokens.tsx`: create (shows the token once with a copy button), list (name, created, last used) and revoke
  - `app/api/rustly/cli/status/route.ts`
  - `app/api/rustly/cli/exercises/[id]/route.ts`
  - `app/api/rustly/cli/attempts/route.ts`
  - route tests
- Modify:
  - `lib/rustly/db/schema.ts`: add `cli_token`, and widen the `attempt.source` enum to `["paste","cli"]`, plus the migration.
  - `lib/rustly/store.ts`: `saveAttempt` accepts a source.
  - `app/rustly/page.tsx`: a "Settings" link.
  - `docs/rustly-setup.md`: a short "CLI API" section with curl examples.

**Interfaces it produces:**
```ts
createToken(db, userId, name): Promise<{ id; token /* shown once */ }>   // refuses beyond 5 active tokens
listTokens(db, userId): Promise<{ id; name; createdAt; lastUsedAt; revoked: boolean }[]>
revokeToken(db, userId, id): Promise<void>
authenticate(req: Request, db): Promise<{ userId } | null>
  // Authorization: Bearer rly_…; sha256 lookup; not revoked; updates last_used_at
  // never falls back to cookies
```

**Endpoints** (all return JSON with `cache-control: no-store`, and 401 without a valid token):
- `GET /api/rustly/cli/status` returns `{ lesson: { moduleId, lessonId, title } | null, exercise: { id, number, title, dir } | null }`. `exercise` is the newest exercise.
- `GET /api/rustly/cli/exercises/:id` returns the zip for the token's user, or 404 if it belongs to another user or doesn't exist. Reuse `zipExercise`.
- `POST /api/rustly/cli/attempts` takes `{ output: string /* ≤ 200 KB */ }`. It parses with `parseCargoOutput`, saves with `source: "cli"` and the current lesson, and returns `{ status, summary }`. Return 413 when the output is too large and 400 for a bad body.

**Server actions** for the settings page check `getUser()`.

- [ ] **Step 1: Write failing tests:**
  - the token round-trip: create, then `authenticate`, then revoke, after which authentication fails;
  - the stored hash differs from the token;
  - a 6th active token is refused;
  - `status`: 401 with no header, 401 with a cookie only, 200 with a valid token;
  - `exercises`: another user's id gives 404;
  - `attempts`: saves `source:"cli"`, 413 when over the limit, and the response contains the parsed status;
  - `listTokens` never returns the token or its hash.
- [ ] **Steps 2–4:** fail, implement, then run all the checks.
- [ ] **Step 5:** Commit with the message `feat(rustly): CLI API with per-user tokens`.
