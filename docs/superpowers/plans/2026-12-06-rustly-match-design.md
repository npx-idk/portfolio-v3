# Rustly Match-the-Design Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild the signed-in dashboard, the skill map and the tutor chat page so they match the chosen screens in `docs/design/rustly.pen`. Add the small amount of data those screens need: sessions, a weekly goal, time spent and a 12-week activity grid.

**Architecture:**
- A new `lib/rustly/activity.ts` derives sessions and time spent from `chat_message` timestamps. Nothing new is stored except a `weekly_goal` setting.
- The three pages are re-laid-out with existing data plus activity. Logic, tools and routes stay as they are.

**Tech Stack:** Next.js 16, React 19, Tailwind 4 with the Rustly tokens in `app/rustly/rustly.css`, Drizzle, Vitest, and the pencil MCP (`mcp__pencil__execute`) for reading exact design values.

**Spec:**
- `docs/superpowers/specs/2026-12-05-rustly-design.md`: the "Look" section.
- The design file `docs/design/rustly.pen` (open in pen.dev). Chosen screens, by node id:
  - `TmkmL`: Tutor — Chat · neutral
  - `U9utKK`: Tutor — Chat · neutral dark
  - `Svrey`: Dashboard — Home · neutral
  - `efiYo`: Skill Map · neutral
  - `e64JF`: Design Language, for tokens and components.

## Global Constraints

- Owner (2026-12-06): "match it". The built pages must follow the design screens above.
- Build the screens **without** the OS frame they were drawn in. Leave out the window title bar ("rustly.app /rustly · …"), the min/max/close icons, the outer desktop and the taskbar ("hello.txt", "about.txt", the clock). The spec says so explicitly.
- **Read exact values from the design.** Use `mcp__pencil__execute` against `file:///Users/hari/Documents/portfolio-v3/docs/design/rustly.pen`:
  - `Get(id, {depth: N, resolveVariables: true})` and `GetVariables()` give fonts, sizes, weights, colours, spacing, borders and copy.
  - `Export([id], "png", "<scratchpad dir>", {scale: 1})` gives a reference image.
  - Never edit the design file. Read only, no `Update`, `Insert` or `Delete`.
- Colours stay on the existing `--r-*` tokens, adding tokens only if the design has a value with no match. The graphite accent is the only accent. Compiler red is for errors only.
- **Fonts:**
  - Instrument Serif for display headings;
  - Geist for body text;
  - Geist Mono for labels, chips, code and the composer, as in the design.
- Light and dark modes. `U9utKK` is the dark reference; derive the dark versions of the dashboard and map from the same tokens.
- Usable at 390px. On narrow screens, the design's multi-column layouts stack into one column. The skill map's 5×2 snake becomes a vertical list with the same cards.
- **Copy:**
  - Use the design's labels and wording, but with real data. Never show a fixture value such as "640 / 900 xp".
  - Where the design says "Ferris" (the composer placeholder "ask ferris, …" and the "Resume with Ferris" button), say "the tutor". The tutor's name is still undecided (spec: "The tutor's name is still open; the UI says 'Tutor'").
- Keep everything Rustly already shows that the design doesn't. Put it below the designed sections, styled to match:
  - badges, recent exercises, plan history, skill map and settings links;
  - on the chat rail: notes, Start a review, and the phone `<details>`.
- No behaviour changes to tools, routes, XP, mastery or auth.
- **Rules:**
  - No `db.transaction`.
  - Scope every query by `user_id`.
  - Never touch `.env.local`.
  - Don't stop or restart any dev server.
  - Never push.
- **Verify:**
  - `pnpm test`
  - `npx tsc --noEmit`
  - `npx eslint components/rustly lib/rustly app/rustly app/api/rustly`
  - `pnpm build`
  - Visual check: render the page component with fixture props to static HTML using the built CSS. Screenshot it in light, dark and at 390px with Playwright from `/private/tmp/claude-501/s/908340268489/scratchpad/stickerkit` (chromium executablePath `$HOME/Library/Caches/ms-playwright/chromium_headless_shell-1254/chrome-headless-shell-mac-arm64/chrome-headless-shell`).
  - Put each screenshot next to the design export, view both, and list the remaining differences in the report.
  - Keep scripts in the scratchpad only.

## Decided (Claude's calls, so the owner can overrule them)

- **Session:** a UTC day on which the learner sent at least one chat message in any thread. "Session 23" is the count of such days.
- **Weekly goal:** sessions this ISO week (Monday–Sunday, UTC) against `settings.weekly_goal`. The default is 5, it can be edited on `/rustly/settings`, and it accepts integers from 1 to 7.
- **Time spent:** the sum of gaps between consecutive messages (both roles, all threads, in time order), with each gap capped at 10 minutes and gaps over 30 minutes counted as 0. Shown as "9h 20m".
- **Last 12 weeks grid:** 12 columns of weeks × 7 rows of days. Each cell's shade is the number of learner messages that day, bucketed into 0 / 1–2 / 3–5 / 6–10 / 11+, using the design's five greys. The header reads "N sessions · longest streak M". The longest streak comes from `computeStreak(...).best`, which keeps the pass-day definition.
- **Dashboard headline:** "<current lesson's first concept title>, today." when there is a position, for example "Borrowing, today.". Otherwise "Rust, today.".
- **Stats card:**
  - "exercises passed": count of `exercise:`/`boss:` xp_events with amount > 0;
  - "time spent";
  - "first-try passes": xp_events with detail `first-try`.
- **Mastery list:**
  - The design groups concepts as "strong" (mastered), "needs review" (fading, plus started below 80) and "not started" (new), each with a bar and a percent.
  - Show the current module's concepts, or all unlocked modules if that reads better within the design's height. Pick one and state which in the report.
- **Chat rail (left, per design):**
  - "MODULE N / 10", the module title, and its required concepts with dot states. Dots follow the map's legend: mastered solid, fading grey, started ringed, new outline, locked dashed.
  - "Exercise in progress": the newest exercise for this module, its signature (first `pub fn` line of the starter), and a 5-segment bar of the last attempt's tests passed/total. The footer reads "last paste · x/y tests · N min ago". Hide the card when there is no exercise.
  - The level and XP bar, the streak and "x/y this week" chips, **Next up** (the existing Start this lesson action), and today's spend.
  - Then notes and Start a review, as now.
- **Quick replies above the composer:** "I'm stuck", "explain differently" and "quiz me". Each sends that text. They are disabled while busy or while a card is pending.
- **Chat messages:**
  - A mono uppercase "TUTOR" / "YOU" label.
  - The tutor's avatar is the square mascot glyph.
  - The learner's message sits in a bordered right-aligned card.
  - Tool cards, the E-code error card and code blocks get the design's look: a left rule, a mono title, a right-aligned action such as "download", "explain" or "copy".

## Review Focus

1. A new user (no messages, no plan, no XP) sees every new section with sensible empty states and nothing breaks: "0/5 sessions", an empty grid, no exercise card (Tasks 1–2, 4).
2. Time-spent gaps: two messages 9 minutes apart count 9 minutes, 25 minutes apart count 10, 40 minutes apart count 0. Messages in different threads still interleave by time (Task 1).
3. ISO week and UTC boundaries: a message at 23:59 UTC on Sunday counts in that week, and one at 00:01 UTC on Monday counts in the next (Task 1).
4. At 390px, no section causes horizontal page scroll. The map cards stack and the connectors are hidden (Tasks 2–4).
5. Dark mode: every new surface (the dark Next up card on the light page, the grid greys, the dot states) keeps text contrast of at least 4.5:1 (Tasks 2–4).

---

### Task 1: Activity data and the weekly goal

**Files:**
- Create: `lib/rustly/activity.ts`, `lib/rustly/activity.test.ts`
- Modify:
  - `lib/rustly/db/schema.ts`: `settings.weekly_goal` int, nullable (default handled in code), plus the migration.
  - `app/rustly/settings/page.tsx`, its actions, and `components/rustly/CliTokens.tsx` (or a sibling `WeeklyGoal.tsx`) for a "Weekly goal" number input (1–7).

**Produces:**
```ts
type Activity = {
  sessionDays: string[]                 // UTC yyyy-mm-dd with ≥1 user message, ascending
  sessionsTotal: number
  thisWeek: { done: number; goal: number }   // ISO week, UTC
  timeSpentMinutes: number
  grid: { date: string; level: 0|1|2|3|4 }[] // 84 days ending today (UTC), oldest first
}
activityFrom(messages: { role: "user"|"assistant"; at: Date }[], goal: number, today: string): Activity   // pure
activity(db, userId, now = new Date()): Promise<Activity>   // reads chat_message createdAt+role across the user's threads (scoped via chat_thread.user_id) and settings.weekly_goal
getWeeklyGoal / setWeeklyGoal(db, userId, goal)             // 1..7, else error "Pick 1 to 7 sessions a week."
```
- [ ] Failing tests covering the Review Focus items 2 and 3, the level buckets, an empty history, goal validation and user scoping. Then implement, run the checks, and commit `feat(rustly): sessions, weekly goal and time spent`.

### Task 2: Dashboard matches "Dashboard — Home · neutral" (`Svrey`)

**Files:**
- Modify: `app/rustly/page.tsx`.
- Create components under `components/rustly/dashboard/`: `Headline`, `NextUpCard`, `WeeklyGoalRing`, `StatsCard`, `MasteryList`, `ActivityGrid`, `SkillStrip`, plus tests.
- Move or retire `XpBar`/`StreakChip`/`ModuleList` usage on the dashboard only as the design requires. Keep the components if the rail still uses them.

**Layout, read from the design:**
- Date label ("SATURDAY 5 DEC · SESSION 23" with real values), then the headline.
- The chips row on the right: streak, freezes, "LVL n name".
- Row 1:
  - the dark Next up card, with "NEXT UP · ~N MIN", the lesson title, a one-line route ("Teach → check question → exercise …"), "Resume with the tutor" and "or review N fading concepts" (link only when N > 0);
  - the weekly goal ring;
  - the level/stats card.
- Row 2:
  - the Mastery list on the left;
  - "Last 12 weeks" with the Skill map strip below it, on the right.
- Below the designed sections: badges, recent exercises, and links (plan history, skill map, settings).
- The no-plan view keeps today's behaviour, restyled to the design's typography.

- [ ] Failing tests:
  - each component renders real values and its empty states;
  - the ring's aria and percent;
  - the grid has 84 cells with the right levels;
  - the skill strip states (done, current, locked) match `unlockedModules` and position.

  Then implement, run the checks, do the visual comparison with `Svrey`, and commit `feat(rustly): dashboard matches the design`.

### Task 3: Skill map matches "Skill Map · neutral" (`efiYo`)

**Files:** modify `components/rustly/SkillMap.tsx` and `ConceptNode.tsx` (concepts become dot-list rows), `app/rustly/map/page.tsx`, and `app/rustly/rustly.css`; update the tests.

**Layout:**
- "TRACK · RUST FOUNDATIONS · N OF 10 REGIONS" label, the "Skill map" heading, and the legend on the right.
- Desktop: a 5×2 snake of region cards. Row 1 runs 01→05 left to right; row 2 runs 06→10 right to left, as in the design. Connector lines join the cards, on a grid-paper background.
- Each card shows:
  - the number;
  - a status label: "boss beaten", "you are here" or "locked";
  - the title;
  - concept rows with state dots;
  - the boss bar: solid with a ✓ when beaten, outlined with a ✗ glyph and the boss title when current, a lock icon when locked;
  - plan side lessons as small rows after the concepts.
- The footnote line at the bottom.
- Below `lg`: a vertical stack of cards with no connectors.

- [ ] Failing tests:
  - snake order and positions (via data attributes or the class order);
  - status labels;
  - dot classes per state;
  - boss bar variants;
  - the locked copy;
  - side lessons.

  Then implement, run the checks, compare with `efiYo`, and commit `feat(rustly): skill map matches the design`.

### Task 4: Tutor chat matches "Tutor — Chat · neutral" (`TmkmL`, dark `U9utKK`)

**Files:**
- Modify:
  - `components/rustly/Chat.tsx`: the rail moves to the left column (`lg:grid-cols-[17rem_minmax(0,1fr)]`), and quick replies are added.
  - `components/rustly/Rail.tsx`: the design's sections in order, then notes and review.
  - `MessageView.tsx`, `ToolCard.tsx` (including the CargoCard error look), `TutorPrompt.tsx` (placeholder "ask the tutor, or paste cargo test output…" and the "⌘↵ send · output is parsed as an attempt" hint line, using the design's styles), and the code block styling in `rustly.css`.
  - `app/rustly/learn/[module]/page.tsx`: the RailData additions (module concepts with mastery states, exercise in progress, week chip).
- Create `components/rustly/QuickReplies.tsx` and tests.

**Rail order, per the design:** large mascot, "MODULE N / 10", title, concept dots, Exercise in progress, level and XP, chips, Next up button, spend. Then notes and review.

**Messages:**
- The tutor's label and avatar.
- The learner's card.
- Tool, error and code cards as in the design.
- The error card keeps compiler red, which is allowed for errors.

- [ ] Failing tests:
  - the rail renders the design's sections with real data, and hides the exercise card when there is none;
  - the quick replies send their exact text and are disabled while busy or pending;
  - the message labels;
  - the error card shows the code and an "explain" action that sends "Explain E0382".

  Then implement, run the checks, compare with `TmkmL` and `U9utKK` at desktop width and 390px, and commit `feat(rustly): tutor chat matches the design`.
