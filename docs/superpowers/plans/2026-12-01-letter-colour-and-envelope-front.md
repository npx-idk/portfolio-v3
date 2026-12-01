# Letter colour and envelope front Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The writer picks one accent colour that styles the whole letter, and the envelope gets a front (from, to, stamp, postmark) that can be turned over.

**Architecture:** The server stores three new optional fields on a letter (`accent`, `from`, `to`). The page derives a full palette from `accent` in one function, `paletteFrom()`, and every texture and CSS token reads from that palette instead of hard-coded hex values. The envelope front is a new canvas texture on the envelope's underside, and turning over is a tweened rotation of the envelope group.

**Tech Stack:** Next.js 16 route handlers (TypeScript), a single-file three.js r149 page (`public/sealed-hello.html`), canvas 2D textures.

**Spec:** `docs/superpowers/specs/2026-12-01-letter-colour-and-envelope-front-design.md`

## Global Constraints

- **No automated tests (owner's instruction).** Verify every task with `npx tsc --noEmit`, `node --check` on the page script, curl, and the headless-Chrome scripts and screenshots in the scratchpad.
- **Default accent:** `#000ECC`. Old letters without `accent`, `from` or `to` render exactly as they do today, apart from the envelope now having a front.
- **Names:** `from` and `to` are optional, trimmed, at most 40 characters, and always rendered as plain text (`textContent` or canvas `fillText`, never `innerHTML`).
- **Empty names:** shown as "from someone" and "for you".
- **Ink contrast:** at least 7:1 against the letter paper.
- **Button text:** white button text on the accent has contrast of at least 4.5:1; darken the accent until it does.
- **Scope:** the portfolio's own desktop and windows are unchanged.

## Review Focus

1. **Very light accents** (`#FFF200`, `#FFFFFF`): the ink and the envelope's printed text stay readable, and the envelope doesn't vanish into the desk.
2. **Very dark accents** (`#000000`): the lining dither and the seal remain visible.
3. **Hostile input:** names containing `<img onerror>`, emoji, or a 40-character word without spaces must not break the front layout or inject markup.
4. **Turn over clicked mid-animation** (during peel, flap or pull): it is ignored, and the peel works only seal side up.
5. **Old letters** saved before this change, which have no accent and no names, open in cobalt with the fallback names.

---

### Task 1: Store accent and names

**Files:**
- Modify: `lib/letters/rules.ts` (`LetterMeta`, `validateMeta`)

**Interfaces:**
- Produces: `LetterMeta` gains `accent: string` (always `#RRGGBB`, uppercase) and `from: string` and `to: string` (possibly empty). `validateMeta` returns them. `StoredLetter` inherits them, so `GET /api/letters/:id` returns them with no route change.

- [ ] **Step 1:** In `validateMeta`, accept `accent` matching `/^#[0-9a-fA-F]{6}$/`; a missing accent becomes `#000ECC`, and a present but invalid one is rejected with 400 "Pick a colour for your letter.". Accept `from` and `to` as strings, trimmed; anything else becomes `""`. More than 40 characters is rejected with "Names can be up to 40 characters.". Add `names: 40` to `LIMITS`.
- [ ] **Step 2: Verify.** Run `npx tsc --noEmit`, expecting no output. Then curl `POST /api/letters` with meta `{"text":"x","font":"hand","captions":[],"accent":"#e4572e","from":"Hari","to":"Meera"}`, expecting 201, and `GET` it, expecting `"accent":"#E4572E","from":"Hari","to":"Meera"`. Repeat with `accent:"red"` (expect 400 "Pick a colour for your letter.") and with a 41-character `to` (expect 400). Restart the dev server first if the rate limit is hit.
- [ ] **Step 3: Commit** with `feat(letters): store accent colour and from/to names`.

### Task 2: One palette from one colour

**Files:**
- Modify: `public/sealed-hello.html`. This covers the CSS (`body`, `.btn.pri`, `.brand`, headings, `#shareUrl`) and the textures: `pocketTex` (#0A18D0), `flapTex` (#0F1ED6), `ditherTex` (#EEF0FF), `drawSeal`, `drawLetter` (paper and ink), the tape and clips in `photoItem` and `voiceItem`, and the desk material and grid (#F4F2EB, #E3E2EA).

**Interfaces:**
- Produces:
  - `paletteFrom(hex: string) → {env, envDeep, lining, liningInk, paper, ink, seal, sealInk, tape, desk, grid, ui, uiText}`, all as `#RRGGBB`.
  - `applyAccent(hex: string): Promise<void>`. It sets `L.accent`, writes CSS variables `--acc`, `--acc-ink`, `--paper`, `--desk` and `--grid` on `:root`, redraws every canvas texture that uses the palette (envelope, flap, lining, seal, letter, items), and sets the desk colour.
  - `L.accent` (default `#000ECC`).

- [ ] **Step 1:** Implement `paletteFrom` with OKLCH conversions in about 30 lines of maths, no library:
  - `env` is the accent; `envDeep` is the accent with L −0.06.
  - `lining` uses L 0.95 at the accent's hue with chroma ×0.25; `liningInk` is `env`.
  - `paper` uses L 0.985 with chroma ≤ 0.012 at the accent's hue.
  - `ink` starts at L 0.32 with chroma ×0.8, and L is lowered in steps of 0.03 until WCAG contrast with `paper` is at least 7.
  - `seal` uses L 0.86 with chroma ×0.35; `sealInk` is `ink`.
  - `tape` uses L 0.9 with chroma ×0.3.
  - `desk` uses L 0.955 with chroma ≤ 0.008; `grid` is `desk` with L −0.035.
  - `ui` is the accent darkened until white text on it has contrast of at least 4.5; `uiText` is `#FFFFFF`.
  - For accents with L > 0.9 (near-white), use `env` = the accent with L 0.86, so the envelope separates from the desk.
- [ ] **Step 2:** Replace every hard-coded palette hex in the textures and CSS listed above with palette or CSS-variable reads. `#000ECC` must not remain anywhere except as the default.
- [ ] **Step 3:** Add a preview param, `?accent=RRGGBB`, that calls `applyAccent` at start-up.
- [ ] **Step 4: Verify.**
  - Run `node --check` on the extracted script; it should exit cleanly.
  - Take headless screenshots at `?accent=000ECC&at=3`, `?accent=E4572E&at=3`, `?accent=FFF200&at=3`, `?accent=000000&at=3` and `?accent=127A7A&at=0`.
  - Each should show the envelope, seal, lining and letter in that colour family, with readable ink. The cobalt shot should look like today's.
  - Also log `paletteFrom` contrast values for the five accents through CDP. Expect ink/paper ≥ 7 and white-on-ui ≥ 4.5 for every one.
- [ ] **Step 5: Commit** with `feat(letter): derive the whole palette from one accent colour`.

### Task 3: Choosing colour and names in the composer

**Files:**
- Modify: `public/sealed-hello.html`. This covers the composer markup next to the font picker, `uploadLetter()` (the meta JSON), `loadShared()`, and the `#writeAnother` reset.

**Interfaces:**
- Consumes: `applyAccent(hex)` and `L.accent` from Task 2; `accent`, `from` and `to` from the Task 1 API.
- Produces: `L.from` and `L.to` (strings).

- [ ] **Step 1: Markup.**
  - A "Colour" row of 8 round swatch buttons, each with an `aria-label` naming the colour and `aria-pressed`:
    - cobalt `#000ECC`
    - tomato `#E4572E`
    - marigold `#F2A900`
    - forest `#2D6A3E`
    - teal `#127A7A`
    - plum `#6B2D6B`
    - rose `#D94F7A`
    - ink `#1A1A1A`
  - Then a ninth "Any colour" control: `<input type="color">` styled as a swatch.
  - Two text inputs, labelled **From** and **To**, each with `maxlength="40"` and placeholders "Your name or a nickname" and "Who it's for".
  - A small live preview: a 120×80 canvas showing the envelope front in the current palette.
- [ ] **Step 2: Behaviour.**
  - Picking a colour calls `applyAccent` and re-renders the preview. Debounce `input` events from the colour picker to 120 ms.
  - Typing in From or To updates `L.from`/`L.to` and the preview.
  - `uploadLetter` sends `accent`, `from` and `to` in meta.
  - `loadShared` calls `applyAccent(d.accent || '#000ECC')` and sets `L.from = d.from || ''` and `L.to = d.to || ''` before `buildItems`.
  - **Write another** resets the names but keeps the colour.
- [ ] **Step 3: Verify.** Extend `cdp-seal.mjs`:
  - Click the tomato swatch, then type "Hari" in From and "Meera" in To.
  - Assert `getComputedStyle(document.documentElement).getPropertyValue('--acc')` is `#E4572E`.
  - Seal, then GET the stored letter. Expect `accent:"#E4572E"`, `from:"Hari"` and `to:"Meera"`.
  - Open the link and assert `--acc` is `#E4572E` in the recipient view. Screenshot the composer.
- [ ] **Step 4: Commit** with `feat(letter): pick a colour and add from/to names in the composer`.

### Task 4: Envelope front and Turn over

**Files:**
- Modify: `public/sealed-hello.html`. This covers `makeEnv` (add the front texture to the envelope's underside face), a new `frontTex(x,w,h)`, `stampAt` (reuse it for the stamp), a new `turnOver()`, the ctrl bar markup, the peel guard in the pointer handlers (`hitEnv`/`setGrab`), and the end of `packUp`.

**Interfaces:**
- Consumes: `paletteFrom`, `L.from`, `L.to`, and `SHARED.createdAt` (fall back to now).
- Produces: `turnOver(): Promise<void>` and `faceUp: 'back'|'front'`.

- [ ] **Step 1: Front texture.**
  - Paper is `env` with grain.
  - "from {L.from || 'someone'}" in Caveat at the top left, in `uiText` on dark envelopes or `ink` on light ones (pick whichever has higher contrast with `env`).
  - "for {L.to || 'you'}" in larger Caveat at the centre, on a 1px rule.
  - A perforated stamp at the top right, drawn with `stampAt` and tinted with `seal` and `sealInk`.
  - A circular postmark overlapping the stamp: two rings, the sealing date as "1 DEC 2026", and "SEALED HELLO" around the edge, in `ink` at 70% opacity.
  - Long names shrink the font to fit the width, down to a minimum, and are then truncated with "…".
- [ ] **Step 2: Turn over.**
  - A **Turn over** button in the ctrl bar, visible only when `st` is `'sealed'` or `'desk'`.
  - `turnOver()` tweens the envelope group over 900 ms: lift 0.6 units, rotate 180° about the envelope's long axis, then settle. It plays the existing paper `burst` sound at the start and a soft `tone` on landing, and toggles `faceUp`.
  - The button label switches between "Turn over" and "Back to the seal".
  - Clicks while a tween runs are ignored.
  - Peel input is ignored unless `faceUp === 'back'`; the hint says "Turn it back over to peel the seal".
- [ ] **Step 3: Writer.** At the end of `packUp`, after the seal lands, call `turnOver()` once, wait for it, and then run `afterSeal`, so the share panel appears over the front.
- [ ] **Step 4: Verify.**
  - Headless screenshots of the recipient view, using a stored letter with names "Hari" and "Meera" and accent `#127A7A`, at the sealed state, after `turnOver()` (call it through CDP) and after turning back.
  - Through CDP, call `turnOver()` twice quickly and assert `faceUp` ends `'front'` from `'back'`, so the second call was ignored.
  - Screenshot a front with `to` set to `<img src=x onerror=alert(1)>` (via the API) and confirm it renders as literal text.
  - Screenshot a front with a 40-character word to check fitting.
- [ ] **Step 5: Commit** with `feat(letter): envelope front with stamp and postmark, turn over to see it`.
