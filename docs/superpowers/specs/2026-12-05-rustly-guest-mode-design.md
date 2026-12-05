# Rustly guest mode: design

**Intent:** visitors who don't want to sign in can still read the course. The owner asked for a "skip auth" button; guests must never reach the tutor ("no agent for guest — they can only read content"). (Owner, 2026-12-05.) Builds on `2026-12-05-rustly-design.md`.

## Goals
- A "Skip — just read the course" button on `/rustly/signin`.
- Guests can read: the course (10 backbone modules with concepts and boss project), a page per module with its concepts and matching Rust Book excerpts, and a rustc error-code lookup.
- No model call, no database write, no cost for guests.

## Non-goals
- Guest tutoring, guest plans, progress, notes, spend.
- Carrying anything over when a guest signs in (nothing is stored).
- Changing the allow-list: signing in stays invite-only.

## Anti-goals
- Any path that lets a guest reach `/api/rustly/tutor` or write rows.
- Storing data about strangers.

## Approaches
- **Guest cookie, read-only pages (chosen).** The button sets an httpOnly `rustly_guest=1` cookie (30 days) via a server action and redirects to `/rustly`. Pages render a guest view when there's no user but the cookie is present.
- Better Auth anonymous accounts (proposed earlier as "B"): rejected once guests have no tutor — the account would store nothing useful and would write user rows for strangers.
- Fully public pages with no button: works, but the owner asked for a button and sign-in stays the default door.

## Decided
- `getViewer()` → `{ kind: "user", user } | { kind: "guest" } | null`. Pages: user → today's behaviour; guest → guest view; null → `/rustly/signin`. The tutor route keeps using `getUser()` only (guests get 401).
- **`/rustly` (guest):** header shows "Guest · Sign in". Course list of the 10 modules (number, title, concept titles, boss title) linking to module pages. An error-code lookup box. A card: "The tutor is for signed-in learners." with a GitHub sign-in button (copy notes it's invite-only).
- **`/rustly/learn/[module]` (guest):** module title, concepts, boss title and brief, then "From the Rust Book": up to 5 bundled book chunks matching the module (from `searchCorpus` over the module's title and concept titles, book results only), each with title, an excerpt and "Read more" linking to `https://doc.rust-lang.org/book/<chapter-stem>.html#<slug>`. In place of the chat: the same sign-in card. No composer, no rail spend/notes.
- **Error lookup:** a GET form on `/rustly` (`?code=E0382`) rendered on the server with `lookupErrorCode`; explanation shown as markdown (no raw HTML), "No explanation found for that code." otherwise.
- **Signing in from guest mode:** the sign-in page stays reachable; signing in works as today; the guest cookie is cleared on sign-in (and "Sign out" lands on the sign-in page as today, not guest mode).
- Sign-in page copy for the button: "Skip — just read the course"; small note under it: "You can read the course without an account. The tutor needs sign-in."

## Left to the builder
- Exact layout within the existing Rustly look; excerpt length; how book chunk refs map to doc.rust-lang.org anchors (best effort, fall back to the chapter URL).
