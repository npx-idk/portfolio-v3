# Rustly setup

Rustly is the Rust tutor at `/rustly`. It needs a Postgres database, GitHub sign-in, and the Vercel AI Gateway. This page covers production, local development, and the first-run checks.

## Environment variables

| Variable | Required | What it is |
| --- | --- | --- |
| `DATABASE_URL` | production | Neon connection string. If unset, Rustly uses a local PGlite database in `.rustly/pglite`. |
| `BETTER_AUTH_SECRET` | yes | Random string, at least 32 characters. Generate one with `openssl rand -base64 32`. |
| `BETTER_AUTH_URL` | yes | The site origin: `https://haridalavai.me` in production, `http://localhost:3000` locally. |
| `GITHUB_CLIENT_ID` | yes | From the GitHub OAuth app. |
| `GITHUB_CLIENT_SECRET` | yes | From the GitHub OAuth app. |
| `RUSTLY_ALLOWED_EMAILS` | yes | Comma-separated list of emails allowed to sign in. Compared trimmed and lower-cased. |
| `AI_GATEWAY_API_KEY` | locally | Vercel AI Gateway key. In production Vercel OIDC is used, so you can leave it unset. |
| `ANTHROPIC_API_KEY` | optional | A Claude API key (https://platform.claude.com/settings/keys). When set, Claude is called directly with this key instead of through the AI Gateway (same models: Sonnet for teaching, Haiku for pasted output). |
| `GOOGLE_GENERATIVE_AI_API_KEY` | optional | A Gemini key (https://aistudio.google.com/apikey). When set, the tutor uses Gemini 3.8 Flash directly with this key for every turn instead of Claude through the AI Gateway. Remove it to go back to Claude. |
| `RUSTLY_DAILY_CAP_USD` | no | Tutor spend cap per user per UTC day. Default `1.00`. A per-user override in the `settings` table wins over it. |

Never commit these. Set them in Vercel (Project, Settings, Environment Variables) or in `.env.local`.

## Production setup

1. In the Vercel dashboard, open the project, go to Storage, and create a Neon database from the Marketplace. Connect it to the project. This sets `DATABASE_URL`.
2. Run the migrations against Neon. Use the unpooled connection string (in Vercel it is `DATABASE_URL_UNPOOLED`; in the Neon console, turn off "Connection pooling"). The pooled one goes through PgBouncer, which is not meant for migrations. From the repo root run:
   `DATABASE_URL="postgres://...?sslmode=require" npx drizzle-kit migrate`
   `drizzle.config.ts` reads `DATABASE_URL`, and drizzle-kit connects with the `pg` driver (a dev dependency, installed by `pnpm install`). If the command exits with no message, it could not connect or a migration failed: drizzle-kit hides the error. Check the connection string and that the database is reachable, then run it again.
3. Create a GitHub OAuth app (GitHub, Settings, Developer settings, OAuth Apps, New):
   - Homepage URL: `https://haridalavai.me/rustly`
   - Authorization callback URL: `https://haridalavai.me/api/auth/callback/github`
4. Copy the client ID, and generate a client secret.
5. In Vercel, set `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` (`https://haridalavai.me`), `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` and `RUSTLY_ALLOWED_EMAILS` (your GitHub email, plus anyone else you invite). Optionally set `RUSTLY_DAILY_CAP_USD`.
6. Enable the AI Gateway for the project. Production uses Vercel OIDC automatically. If you prefer a key, create one in the AI Gateway tab and set `AI_GATEWAY_API_KEY`.
7. Check the project's Node.js version (Settings, General) is 22 or higher. `ai@7` requires it.
8. Redeploy so the new variables apply.

The tutor route sets its own 60 second limit, so `vercel.json` needs no change.

## Before every deploy

Apply any new drizzle migrations to Neon before you deploy (or merge) code that needs them. The app does not migrate Neon itself, so a deploy ahead of its migration fails on the missing column or table. For example, migration `0007` adds `exercise.module_id`, which creating an exercise writes.

From the repo root, with Neon's unpooled connection string (`DATABASE_URL_UNPOOLED` in Vercel):

```
DATABASE_URL="<Neon unpooled connection string>" npx drizzle-kit migrate
```

It applies only the migrations in `drizzle/` that Neon has not seen yet, so running it again is safe. It prints `migrations applied successfully!` when done; if it exits with no message, see production step 2. Then deploy.

## Adding or removing someone

1. Edit `RUSTLY_ALLOWED_EMAILS` in Vercel and add their GitHub email, separated by a comma.
2. Redeploy. The new person can sign in right away.

To remove someone, delete their email from the list and redeploy. Their access ends on their next request, even if they are already signed in. Anyone not on the list is sent to `/rustly/signin?error=invite-only` and no user row is created.

## Local development

1. Install dependencies: `pnpm install`. Use Node 22 or higher.
2. Create a GitHub OAuth app for localhost with homepage `http://localhost:3000/rustly` and callback `http://localhost:3000/api/auth/callback/github`.
3. Create `.env.local` in the repo root:
   ```
   BETTER_AUTH_SECRET=<random string>
   BETTER_AUTH_URL=http://localhost:3000
   GITHUB_CLIENT_ID=<from the localhost app>
   GITHUB_CLIENT_SECRET=<from the localhost app>
   RUSTLY_ALLOWED_EMAILS=you@example.com
   AI_GATEWAY_API_KEY=<your AI Gateway key>
   ```
   Leave `DATABASE_URL` out. Rustly then uses PGlite in `.rustly/` (gitignored) and applies the migrations itself.
4. Run `pnpm dev` and open `http://localhost:3000/rustly`.

## Other tasks

- Change the schema: edit `lib/rustly/db/schema.ts`, run `pnpm db:generate`, commit the new files in `drizzle/`, then migrate Neon as in "Before every deploy".
- Rebuild the corpus (compiler error index and book chunks in `rustly/`): `pnpm corpus:build`. It needs `git` and network access.
- Run checks: `pnpm test` and `npx tsc --noEmit`.

## CLI API

The future `rf` CLI talks to Rustly with a personal token, not a session cookie. Create one at `/rustly/settings` (it is shown once; only its SHA-256 hash is stored), keep it in an environment variable such as `RUSTLY_TOKEN`, and revoke it there when you no longer need it. Each user can have up to 5 active tokens. Every response is JSON with `cache-control: no-store` (except the zip), and a missing, unknown or revoked token gets a 401, as does a token whose user has been removed from `RUSTLY_ALLOWED_EMAILS`.

Current lesson and newest exercise:

```sh
curl -fsS https://<your-domain>/api/rustly/cli/status -H "Authorization: Bearer $RUSTLY_TOKEN"
```

Download an exercise as a zip (404 if it isn't yours):

```sh
curl -fsS https://<your-domain>/api/rustly/cli/exercises/<exercise-id> -H "Authorization: Bearer $RUSTLY_TOKEN" -o ex.zip
```

Send `cargo test` output as an attempt on the current lesson (at most 200 KB; returns `{ status, summary }`):

```sh
cargo test 2>&1 | jq -Rs '{output: .}' | curl -fsS -X POST https://<your-domain>/api/rustly/cli/attempts -H "Authorization: Bearer $RUSTLY_TOKEN" -H "content-type: application/json" --data-binary @-
```

Badges: "Clippy clean" is earned from a passing paste (in the chat or through this API) that includes the `cargo clippy` command line and has no `warning:` lines, so send the whole `cargo clippy` run, command line included.

## First-run checklist

Do this once, after the credentials are in place. It needs a real GitHub login and a live model, so it has not been run for you.

1. Open `/rustly` and sign in with GitHub, using an email on the list.
2. Complete onboarding. A plan card appears. Accept it.
3. Open a lesson and paste a compiler error into the chat. The tutor should answer, using the cheaper model for pasted output.
4. Reload the page. The chat and progress should still be there.
5. Check the spend cap: set `RUSTLY_DAILY_CAP_USD=0`, redeploy (or restart locally), and send a message. You should see "You've reached today's tutor budget ($0.00)..." with no model call. Restore the value afterwards.
6. Sign in with a second GitHub account whose email is not on the list. You should land on `/rustly/signin?error=invite-only`.
