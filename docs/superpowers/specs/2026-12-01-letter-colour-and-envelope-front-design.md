# Letter colour and envelope front: design

**Intent:** writers express themselves. A letter should feel like theirs. (Owner, 2026-12-01)

## Goals
- The writer picks **one accent colour**; the whole letter experience takes its look from it. One colour is the only control (no per-part overrides).
- The envelope has a **front** the recipient can turn over to see: who it's from, who it's for, a stamp, a postmark.

## Non-goals
- Per-part colour pickers, pattern or texture choices (later, maybe).
- Changing the portfolio's own desktop or window colours.

## Approaches
- **Store only the accent, derive everything in the page (chosen).** Smallest data; colour rules live in one place and can be tuned for all letters, old ones included.
- Store the full derived palette per letter: freezes today's rules into every letter for no gain.
- Preset themes only: rules out "any colour", which the owner wants.

## Decided
- New letter fields: `accent` (`#RRGGBB`, default portfolio cobalt `#000ECC`), `from` and `to` (optional, ≤ 40 characters, plain text). Old letters fall back to cobalt and "someone" / "you".
- Derived palette: envelope = accent; flap lining = dither of accent + light tint; letter paper = pale tint; ink = deep shade darkened until contrast with the paper is at least 7:1; seal = tinted foil; tape = soft tint; desk = muted near-neutral with grid; buttons and headings = accent (darkened if needed to stay readable with white text). Light (yellow) and dark (black) accents stay readable.
- Composer: 8 swatches (cobalt, tomato, marigold, forest, teal, plum, rose, ink) + "any colour"; From and To fields; changes restyle the scene and a small envelope-and-letter preview live.
- Envelope front: accent paper; "from <name>" handwritten top left; "for <name>" handwritten centre on a line; a perforated stamp tinted to the accent top right; a postmark with the sealing date over it. Empty names show "from someone" / "for you".
- Turning over: recipients start on the back (seal). A **Turn over** button flips the envelope in 3D (lifts, turns, settles, paper sound); again to flip back. Available while sealed and on the desk; not during flap/pull steps. Peeling works only when the seal side faces up.
- Writer: after the seal presses down, the envelope turns over once to show the front before the share panel appears.
- Recipient opens in the writer's colour.

## Left to the builder
- Exact palette maths (OKLCH), swatch hex values, stamp artwork, flip timing.
