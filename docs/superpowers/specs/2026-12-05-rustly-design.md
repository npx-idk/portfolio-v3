# Rustly: design

**Intent:** the owner wants to learn Rust. Books can't look at their code and errors; chatbots forget where they are and give away answers. Rustly is a tutor that teaches from a curriculum, reads their pasted compiler output, guides with questions and graded hints, and tracks mastery, reachable from any laptop because it lives on their portfolio. (Owner, 2026-12-05; source PRD "Rustforge PRD v0.1", 5 Dec 2026.)

**What matters most:** they start learning Rust quickly. The tool must not eat the study time (the PRD's own top risk). Phase 1 is deliberately small.

## Goals
- Never stay stuck: paste an error and get a plain-language explanation tied to their code within one exchange.
- Learn by doing: every concept ends with an exercise solved in their own editor and checked with `cargo test` in their own terminal.
- See progress at a glance: mastered, fading, next.
- Fluency, not dependence: questions and a 3-step hint ladder; full solutions only on an explicit "show me the solution" (which forfeits that exercise's XP).
- Success measures (from the PRD): modules 1–3 within 2 weeks of first use; most compiler errors resolved within 10 minutes; practice 4+ days a week for a month; pass the ownership boss without the final hint; earlier modules stay above 70% mastery.

## Non-goals
- In-browser editor or hosted code execution of the learner's code. Their terminal and editor are the IDE.
- Public sign-up, leaderboards, sharing, social features.
- A hand-written course library (the tutor teaches from an outline).
- The portfolio redesign (separate project, after Rustly).

## Anti-goals
- Building Rustly becomes the hobby instead of learning Rust.
- The tutor hands over answers, so nothing is learned.
- Strangers run up the owner's model bill.
- Loss-based dark patterns: a broken streak never removes XP, levels or badges; notifications opt-in, at most one a day.

## Constraints
- Lives in this repo (`portfolio-v3`: Next.js 16 App Router, React 19, Tailwind 4, deployed on Vercel), under the owner's domain. No separate domain.
- Code always runs on the learner's machine. Vercel functions have no Rust toolchain, so the server never runs `cargo` or `rustc`.
- Storage on Vercel (the repo already uses Vercel KV and Blob for `sealed-hello`).
- The portfolio's OS desktop is being retired later, so Rustly must not depend on the OS window chrome.

## Approaches

**How results get from the laptop to the hosted tutor**
- Paste only: tutor offers exercise files as a download; learner pastes `cargo test` output into chat. Zero setup, some friction.
- Small `rf` CLI (`rf pull`, `rf check` posting results with a token): smoothest, but another thing to build before learning.
- **Paste first, then a CLI the learner writes in Rust (chosen).** Phase 1 is paste-only. Around modules 6–7 the tutor sets `rf` itself as a boss project (file I/O, `std::process::Command`, JSON, HTTP), so the tool becomes coursework, not a detour.

**Look**
- Same family as the portfolio (chosen), vs. same bones with a rust accent, vs. a separate world. After the owner decided to retire the OS, Rustly keeps the family look but drops the window/taskbar frame and becomes its own page.

**Type** (five pairings compared in `rustly.pen` → `Type Options`)
- **B, Editorial (chosen):** Instrument Serif headings, Geist for reading, Geist Mono for code, labels and numbers. Long tutor replies read better in a sans than all-mono.

**Mascot**
- Ferris (Rust's public-domain crab) vs. **an original character (chosen)**: a hard-edged square with two eyes, reusable across the portfolio. Already built (see below).

## Decided

### Where it lives
- Routes under `/rustly` (e.g. `/rustly` dashboard, `/rustly/learn/[module]` tutor thread, `/rustly/map`). API under `/api/rustly/*`, Node runtime.
- A standalone page: paper background, simple header, no OS title bar or taskbar.
- Fonts Instrument Serif and Geist Mono load only on `/rustly` routes (Geist is already site-wide). The root layout sets JetBrains Mono as `--font-mono` and `font-mono` on the whole page, so the `/rustly` layout overrides both.

### Accounts and cost
- Better Auth with GitHub sign-in. Sign-in only for emails on an allow-list (env var), starting with the owner. Opening it to others later = editing the list. *(Claude's call, not objected to.)*
- Every learner-state row carries a user id. Each user gets their own progress, threads, notes.
- Per-user soft daily spend cap (default $1.00), shown in the side rail; when hit, the tutor stops and says so.

### Storage
- Postgres on Vercel (Neon via the Vercel Marketplace) with Drizzle ORM. *(Claude's call: closest to the PRD's SQLite + Drizzle.)*
- Entities from the PRD, each with `user_id` (except `concept`, which is shared and synced from the backbone file): `exercise`, `attempt`, `hint_event`, `concept_mastery`, `xp_event` (append-only; totals and level derived), `streak`, `learner_note`, `chat_thread` + `chat_message` (AI SDK `UIMessage` JSON, one thread per module), `settings` (model choices, spend cap), `plan_version` (the learner's curriculum plan as JSON, one row per version, with the reason for the change), `plan_proposal` (a proposed change: diff, reason, trigger, status pending/accepted/declined). Plus Better Auth's tables.
- `exercise` stores its files (Cargo.toml, README.md, src/lib.rs, tests/check.rs) and its hidden reference solution in the database, never shown to the learner.
- `attempt.source` is `paste` in Phase 1, `cli` later.

### The tutor agent
- AI SDK 7 `ToolLoopAgent` at `/api/rustly/tutor`, `useChat` with a typed `UIMessage` on the client; tool activity renders as cards ("created 4 files", "tests 3/5", "hint 2", "E0382").
- `stopWhen: stepCountIs(8)`.
- Every turn starts with context: the current plan position (module, lesson, concept), active exercise, last attempt, learner notes.
- Models through AI Gateway: a strong model for teaching and code review (`anthropic/claude-sonnet-5-5`), a fast one for error explanations (`anthropic/claude-haiku-5-5`). Prompt caching on.
- Modes from the PRD: Setup doctor, Teach, Exercise, Explain error, Hint ladder, Code review, Review & quiz, Free ask.
- Setup doctor, hosted: the tutor asks the learner to run `rustc --version`, `cargo --version` etc. and paste the output, then walks through fixes.
- Answer policy: no full solution for an unpassed exercise unless the learner types "show me the solution"; that skips XP for it.

**Tools (Phase 1–2, hosted):**

| Tool | Does | Guard |
|---|---|---|
| `getProgress` | mastery per concept, current module, streak, recent attempts | read only |
| `getLearnerNotes` / `saveLearnerNote` | recurring misconceptions ("confuses &str and String") | list the learner can see and edit |
| `searchCurriculum` | keyword search over the backbone, the learner's plan and bundled Rust Book chunks | read only |
| `draftPlan` | writes the learner's first plan from the backbone and the onboarding chat | `needsApproval`: the learner sees the plan and accepts it |
| `proposePlanChange` | proposes adding, reordering, shortening or skipping lessons, with the reason | `needsApproval`: shown as a before/after card; accept or decline; checked against the backbone rules before it's offered |
| `explainErrorCode` | looks up the bundled rustc error index (the text of `rustc --explain`) plus curated notes | read only |
| `parseCargoOutput` | turns pasted `cargo test` / `cargo build` output into status, per-test pass/fail and diagnostics; saves an attempt | writes an attempt |
| `createExercise` | builds an exercise from a fixed spec (task, starter, tests, 3 hints, hidden solution) | `needsApproval`: preview, learner clicks before it's saved |
| `revealHint` | next hint level for the current exercise | hints 1–2 are free but logged (they lower the mastery credit); hint 3 costs −50% XP, so only it uses `needsApproval` *(Claude's call)* |
| `recordResult` | quiz answers and exercise outcomes → mastery and XP, in one transaction | writes progress |

`readWorkspace` and `runCheck` from the PRD are dropped until the `rf` CLI exists.

### Exercises
- Std-only cargo projects: `Cargo.toml`, `README.md` (task, no hints), `src/lib.rs` (starter with `todo!()`), `tests/check.rs`.
- Delivered as a **zip download** plus a copyable one-line shell command that creates the folder, e.g. under `~/rustly/exercises/04-ownership-01/`.
- Types from the PRD: fix the compiler, implement, predict the output, refactor (tests + clippy), boss.
- Quality check before handing over: the server can't run cargo, so the tutor's hidden solution is verified against the tests through the public Rust Playground execute API (single-crate, std-only, which fits these exercises). If the Playground is unavailable, the exercise is still offered but marked "unverified". *(Claude's call.)*

### Curriculum: a fixed backbone, a plan Rustly writes and evolves
The owner wants Rustly to plan the course and keep adapting it to their progress. Chosen shape: a fixed backbone with flexible details (vs. a fully generated course, which risks gaps and a skill map that keeps moving; vs. a fixed course with adaptive pacing only, which isn't planning).

- **Backbone (fixed, in the repo, e.g. `rustly/backbone.yaml`):** the track "Rust Foundations" and its 10 modules in order — getting started; values and types; control flow and functions; ownership and borrowing; structs and enums; error handling; collections; traits and generics; lifetimes; final project (mini grep) — each with its **required concepts**, prerequisites and boss spec. Module 6 or 7 also gets the `rf` CLI boss.
- **Plan (per learner, in the database, versioned):** the lessons inside each module — what each teaches, which concepts it covers, its exercise, order, estimated time. Rustly drafts it.
- **First plan:** a short onboarding chat (background, e.g. "senior TypeScript/React engineer"; goals; time per week; anything already tried), then `draftPlan`. Modules 1–3 planned in detail, later modules as outlines that Rustly fills in about one module ahead.
- **Rustly may:** add a lesson (remedial or stretch) inside a module; reorder lessons within a module; shorten or skip a lesson when there's evidence (a passed check question or exercise covering it); propose an optional side track (e.g. async, WebAssembly) between modules.
- **Rustly may not:** drop a required concept; move a module before its prerequisites; skip a boss. Proposals that break a rule are rejected by code before they're shown.
- **When it proposes:** the same error code three times on one concept; two clean first-try passes in a row on a concept; a failed boss; mastery fading below 50% on a concept a later lesson depends on; or the learner asks ("I want async sooner"). *(Claude's call on the exact triggers; tune with use.)*
- **How it's shown:** a before/after card in the chat with a one-line reason ("You've hit E0382 three times with loops → add *moves inside loops* before slices"). Accept makes a new `plan_version`; decline is logged so Rustly doesn't re-propose the same change soon.
- The skill map draws from the backbone (regions and required concepts) plus the plan's extra lessons as small side nodes, so it stays stable while the course evolves.
- A plan history view lists each version and its reason.

### Game layer (from the PRD, unchanged)
- XP: check question +10, exercise +25, boss +150, first-submit bonus +10, −50% if the final hint was revealed. Levels ~1.4× each (Rookie Crab → Borrow Checker Whisperer → Ferris Knight — names can change).
- Streak: one passed exercise a day; up to 2 freezes (1 per 7-day streak).
- Mastery 0–100% per concept from recency and cleanness of passes; spaced-repetition decay; review sets restore it.
- Skill map: regions per module, nodes light at ≥ 80%, a region unlocks when its boss is beaten. Badges: fixed list ("First compile", "Zero clones", "Clippy clean", "7-day streak").

### Look (design file: `docs/design/rustly.pen`)
- Screens: `Tutor — Chat`, `Dashboard — Home`, `Skill Map` (designed inside the old OS frame; build them without it).
- Colours: paper `#F4F2EB`, ink `#0A0A0A`, **neutral graphite accent only** (`#2B2A27` light / `#E4E1DA` dark), compiler red `#E7000B` for errors only. Meaning is carried by how full the accent is: mastered = solid, fading = 50%, started = 15% fill + outline, new = outline, locked = dashed. *(Claude's call: the owner found the blue hard on the eyes; a theme toggle was offered and not taken up.)*
- Light and dark modes.
- Components: tutor message, your message, code block, tool card (files / tests / hint / error), hint ladder, XP bar, stat chip, concept node, composer, buttons.

### Mascot (built)
- `components/mascot/Mascot.tsx`: a hard-edged square, crisp rectangle eyes, curved eyes when closed (◠ happy, ◡ blink/asleep), rough "boiling" body edge using the `hello.txt` noise filter. 21 states; Rustly uses: `idle`, `listening` (learner typing), `thinking` (waiting for the first token), `talking` (streaming), `happy` (tests pass / right answer), `puzzled` (compile error / wrong answer), `proud` (boss beaten / level up), `sleepy` (away 2+ days).
- Colour comes from `--brand-primary`; on `/rustly` that variable is set to the graphite accent.
- The chat avatar is a small version; the side rail shows a large one.
- The tutor's name is still open; the UI says "Tutor" until it's chosen.

### Phases
The implementation plan details Phase 1 only; Phases 2–3 stay sketched here and get their own plans once Phase 1 is in real use, so real use shapes the exercise spec, mastery formula and XP numbers. *(Claude's call.)*

1. **A tutor that teaches and unblocks** (2–3 weekends): auth + allow-list, storage, tutor chat with mascot, backbone file, onboarding chat + `draftPlan` (modules 1–3 in detail), Teach mode (exercises given inline in chat as code to type and run, results pasted back), Setup doctor, paste parsing and attempts, `explainErrorCode`, one thread per module, spend cap. *Done when* they finish module 1 with it and could get past their original lesson-1 problem.
2. **Guided, adaptive course** (+2–3 weekends): `proposePlanChange` and its triggers, plan history, Exercise mode with `createExercise` + zip + Playground verification, hint ladder, XP, levels, streak, dashboard. *Done when* they complete modules 2–4 using only Rustly and their terminal, and at least one accepted plan change came from their own struggles.
3. **Mastery and polish** (+2 weekends): mastery decay, review sets, skill map, badges, learner notes UI, Code review mode; API endpoints for the `rf` CLI (token per user). *Done when* reviews keep earlier modules above 70%.

## Open
- The tutor's name.
- What the original lesson-1 problem was (useful as a first test case; doesn't change the plan).

## Left to the builder
- Exact schema columns and indexes, migrations, Better Auth configuration details.
- Parsing rules for pasted cargo output (human-readable text, not JSON).
- Prompt wording, exercise spec schema, chunking of the Rust Book and error index.
- Route structure beyond the three main pages, loading/empty/error states, mobile layout.
- Spend tracking method (token usage × model price).
