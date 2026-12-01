# Sealed Hello Shareable Letters Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A visitor writes a letter on `/sealed-hello.html`, attaches up to 3 photos and 1 voice note, seals it, and gets a link that opens the envelope experience with their letter inside.

**Architecture:** A Next.js route handler stores the letter (text, style, captions) in Vercel KV and the files in Vercel Blob; in development both fall back to a local `.letters/` folder, mirroring `app/api/notes/route.ts`. The static page uploads on Seal, then reads the letter back when opened with `?l=<id>` and starts in recipient mode.

**Tech Stack:** Next.js 16 route handlers, `@vercel/kv` (already installed), `@vercel/blob` (new), Vitest (new, dev only), plain JS in `public/sealed-hello.html`.

**Spec (approved in conversation, 2026-12-01):**
- Seal uploads the letter; the writer gets a link `/sealed-hello.html?l=<id>` with Copy and Share.
- Opening a link starts as the recipient: sealed envelope → peel → flap → letter out → attachments pinned on the letter. No composer. A **Write your own** button at the desk.
- Opening the page without `?l=` behaves as today (sample letter, composer).
- Limits: **3 photos** (downscaled in the browser to max 1600px JPEG before upload), **1 voice note** of 5 MB, **no video**, text up to 5,000 characters, photo captions up to 120 characters.
- Ids: random, 22 characters, base62.
- Letters and their files expire after **30 days**; the page says so.
- Rate limit: **10 letters per hour** per visitor (IP).
- No accounts, no editing after sealing. No email.

## Global Constraints

- Photos: max 3, each ≤ 5 MB after downscale, types `image/jpeg`, `image/png`, `image/webp`.
- Voice: max 1, ≤ 5 MB, type starting with `audio/`.
- Text: 1–5,000 characters after trim. Font: one of `hand`, `book`, `type`. Caption ≤ 120 characters.
- Id: 22 characters from `[0-9A-Za-z]`, generated with `crypto.getRandomValues`.
- TTL: 30 days (`2592000` seconds). Rate limit: 10 per 3600 s per IP.
- Production storage is used only when `KV_REST_API_URL` and `BLOB_READ_WRITE_TOKEN` are set; otherwise `.letters/` (gitignored).
- Copy rules: sentence case, plain words; errors say what happened and what to do.

## Review Focus

1. A link for a letter that expired or never existed → the page shows "This letter has expired or the link is wrong" with a **Write your own** button, never a blank desk.
2. An eleventh upload in an hour → 429 and the page says "You've sent a lot of letters this hour. Try again later."; the writer's letter stays in the composer.
3. Upload fails mid-way (network drop) → no half letter is saved; the composer stays open with the text intact and a retry message.
4. A huge phone photo (12 MP HEIC/JPEG) → downscaled client-side before upload so it fits the 5 MB cap; HEIC that the browser cannot decode is rejected with a clear message.
5. Recipient opens on a phone inside an in-app browser → letter loads and media URLs are absolute and public (no cookies needed).

---

### Task 1: Letter rules and ids

**Files:**
- Create: `lib/letters/rules.ts`
- Test: `lib/letters/rules.test.ts`
- Modify: `package.json` (add `vitest` dev dependency and `"test": "vitest run"`)

**Interfaces:**
- Produces:
  - `type LetterFont = "hand" | "book" | "type"`
  - `interface LetterMeta { text: string; font: LetterFont; captions: string[] }`
  - `interface StoredLetter extends LetterMeta { id: string; createdAt: string; expiresAt: string; photos: string[]; voice: string | null }` (photo/voice are URLs)
  - `const LIMITS = { photos: 3, voices: 1, fileBytes: 5_000_000, text: 5000, caption: 120, ttlSeconds: 2_592_000, perHour: 10 }`
  - `newLetterId(): string`
  - `validateMeta(input: unknown): { ok: true; meta: LetterMeta } | { ok: false; error: string }`
  - `validateFiles(photos: { type: string; size: number }[], voices: { type: string; size: number }[]): string | null` (null = ok, else error text)

- [ ] **Step 1: Write failing tests** — `newLetterId` returns 22 chars matching `/^[0-9A-Za-z]{22}$/` and two calls differ; `validateMeta` rejects empty text, 5,001 chars, font `"comic"`, caption of 121 chars, and accepts `{text:"hi",font:"hand",captions:[]}` (trims text); `validateFiles` rejects 4 photos, a photo of 5,000,001 bytes, `image/gif`, 2 voices, `video/mp4` as voice, and accepts 3 jpegs + 1 `audio/wav`.
- [ ] **Step 2:** `pnpm add -D vitest && pnpm test` → FAIL (module missing).
- [ ] **Step 3:** Implement `lib/letters/rules.ts` with the interfaces above.
- [ ] **Step 4:** `pnpm test` → PASS.
- [ ] **Step 5:** Commit `feat(letters): rules, limits and ids`.

### Task 2: Storage (KV + Blob, local fallback)

**Files:**
- Create: `lib/letters/store.ts`
- Test: `lib/letters/store.test.ts`
- Modify: `.gitignore` (add `.letters/`), `package.json` (add `@vercel/blob`)

**Interfaces:**
- Consumes: `LIMITS`, `StoredLetter`, `LetterMeta` from Task 1.
- Produces:
  - `saveLetter(meta: LetterMeta, photos: File[], voice: File | null, origin: string): Promise<StoredLetter>` — writes files first, then the record (so a failed file write leaves no record).
  - `getLetter(id: string): Promise<StoredLetter | null>` — null when missing or `expiresAt` is past.
  - `hitRateLimit(ip: string): Promise<boolean>` — true when this call exceeds 10 in the current hour.
  - `readLocalMedia(id: string, name: string): Promise<{ body: Buffer; type: string } | null>` (dev only)
- Local layout: `.letters/<id>.json`, `.letters/media/<id>/photo-0.jpg`, `.../voice.<ext>`; local media URLs are `${origin}/api/letters/<id>/media/<name>`.
- Production: KV key `letter:<id>` with `ex: LIMITS.ttlSeconds`; Blob path `letters/<id>/<name>` with `access: "public"`; rate key `letters:rate:<ip>:<hour>` via `incr` + `expire 3600`.

- [ ] **Step 1: Write failing tests** (local mode, `process.env` without KV/Blob, temp cwd): save then get returns same text/font/captions and 1 photo URL ending `/media/photo-0.jpg`; `getLetter` of unknown id → null; a record with `expiresAt` in the past → null; `hitRateLimit` returns false 10 times then true on the 11th for the same IP, false for a different IP.
- [ ] **Step 2:** `pnpm test` → FAIL.
- [ ] **Step 3:** Implement `lib/letters/store.ts` (dynamic-import `@vercel/kv` and `@vercel/blob` only when env vars exist, as `app/api/notes/route.ts` does; local rate limit in a module-level `Map`).
- [ ] **Step 4:** `pnpm test` → PASS.
- [ ] **Step 5:** Commit `feat(letters): storage with local fallback`.

### Task 3: API routes

**Files:**
- Create: `app/api/letters/route.ts` (POST), `app/api/letters/[id]/route.ts` (GET), `app/api/letters/[id]/media/[name]/route.ts` (GET, local only)

**Interfaces:**
- Consumes: Task 1 validators, Task 2 store.
- Produces:
  - `POST /api/letters` — `multipart/form-data` with `meta` (JSON string of `LetterMeta`), `photo0..photo2`, `voice`. Responses: `201 {id, url}`, `400 {error}`, `413 {error}`, `429 {error:"You've sent a lot of letters this hour. Try again later."}`.
  - `GET /api/letters/:id` — `200 StoredLetter` or `404 {error:"This letter has expired or the link is wrong."}`; `Cache-Control: no-store`.
  - `GET /api/letters/:id/media/:name` — streams the local file with its type; 404 when not found or when production storage is configured.

- [ ] **Step 1:** Start dev server; `curl -F meta='{"text":"hi","font":"hand","captions":[]}' localhost:3000/api/letters` → expect FAIL (404 route missing).
- [ ] **Step 2:** Implement the three routes (IP from `x-forwarded-for` first entry, fallback `"local"`; origin from the request URL).
- [ ] **Step 3: Verify:** the curl above → `201` with a 22-char id; `curl localhost:3000/api/letters/<id>` → letter JSON; posting with 4 `photoN` files → 400; `curl localhost:3000/api/letters/doesnotexist0000000000` → 404 with the message; 11 posts in a row → the 11th is 429.
- [ ] **Step 4:** `pnpm typecheck` → no errors.
- [ ] **Step 5:** Commit `feat(letters): api routes`.

### Task 4: Writer flow in the page (upload, share link)

**Files:**
- Modify: `public/sealed-hello.html`

**Interfaces:**
- Consumes: `POST /api/letters` from Task 3.
- Produces (in-page): `async function uploadLetter(): Promise<{id:string,url:string}>`; share panel element `#share` with `#shareUrl`, `#copyLink`, `#shareLink`, `#writeAnother`.

- [ ] **Step 1:** Composer limits: hide `+ Video`; `+ Photos` stops at 3 (button disabled with note "3 photos max"); `+ Voice note` stops at 1; drop the sample video; sample letter keeps 3 photos + 1 voice.
- [ ] **Step 2:** `downscale(file): Promise<Blob>` — draw to canvas, longest side ≤ 1600, `image/jpeg` quality 0.85; reject with "That photo format can't be read here. Try a JPEG or PNG." if the image fails to decode.
- [ ] **Step 3:** Seal flow: `uploadLetter()` first (button shows "Sealing…" and is disabled); on success run the existing pack animation, then show `#share` with the URL, **Copy link** (Clipboard API, falls back to selecting the text), **Share** (`navigator.share` when available), **Write another**, and the line "This letter opens for 30 days." On 429/400/network error keep the composer open with the server's message under the Seal button.
- [ ] **Step 4: Verify** in the browser at `localhost:3000/sealed-hello.html`: write, add 3 photos and a voice file, Seal → envelope packs → share panel shows `http://localhost:3000/sealed-hello.html?l=<22 chars>`; Copy puts it on the clipboard; a 4th photo cannot be added.
- [ ] **Step 5:** Commit `feat(letters): seal uploads and shows a share link`.

### Task 5: Recipient mode

**Files:**
- Modify: `public/sealed-hello.html`

**Interfaces:**
- Consumes: `GET /api/letters/:id` from Task 3.
- Produces (in-page): `async function loadShared(id: string): Promise<boolean>` (fills `L` from the response, returns false on 404).

- [ ] **Step 1:** On load, if `?l=` is present: show "Opening your letter" on the loader, call `loadShared`, build items and draw the letter from the stored text/font/captions/photos/voice, never open the composer, hide the **Write** and **Open again** buttons, start at the sealed envelope. Signature "— Indigo Heron" stays only if the writer wrote it (text is shown as written).
- [ ] **Step 2:** At the desk and in the reader footer add **Write your own** → navigates to `/sealed-hello.html` (no `?l=`).
- [ ] **Step 3:** Missing/expired letter: a centred card "This letter has expired or the link is wrong." with **Write your own**.
- [ ] **Step 4: Verify** in the browser: open the link from Task 4 in a fresh tab → sealed envelope → peel → flap → letter shows the text and the 3 photos and the voice cassette pinned; tapping the cassette plays the voice note; `?l=doesnotexist0000000000` shows the expired card.
- [ ] **Step 5:** Commit `feat(letters): open shared letters as the recipient`.

### Task 6: Expiry cleanup for stored files

**Files:**
- Create: `app/api/letters/cleanup/route.ts`, `vercel.json`

**Interfaces:**
- Consumes: Blob `list`/`del` from `@vercel/blob`.
- Produces: `GET /api/letters/cleanup` — requires `Authorization: Bearer ${CRON_SECRET}`; deletes Blob objects under `letters/` uploaded more than 30 days ago; returns `{deleted:number}`. `vercel.json` cron: `{"crons":[{"path":"/api/letters/cleanup","schedule":"0 3 * * *"}]}`.

- [ ] **Step 1:** Without the header → 401 (curl). With production storage unset → `{deleted:0}`.
- [ ] **Step 2:** Implement; `pnpm typecheck`.
- [ ] **Step 3:** Commit `feat(letters): daily cleanup of expired files`.

---

## Before deploying (for the owner)

In the Vercel project: create a **Blob** store and connect it (adds `BLOB_READ_WRITE_TOKEN`), make sure the existing **KV** store is connected (`KV_REST_API_URL`, `KV_REST_API_TOKEN`), and set `CRON_SECRET`.
