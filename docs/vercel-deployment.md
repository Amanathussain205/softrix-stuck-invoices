# Deploying on Vercel

The app runs as **two Vercel projects** made from the same GitHub repo, plus the Neon database.

| Vercel project | Root Directory | What it is |
|---|---|---|
| `softrix-invoices` | `apps/web` | The dashboard (Next.js). Forwards `/api/...` to the API project. |
| `softrix-invoices-api` | `apps/api` | The Express API, run as one Vercel Function (`apps/api/api/index.ts`). |

Each folder has its own `vercel.json` with the install and build commands (the shared
packages in `packages/` are built first). Leave "Include files outside the root directory"
turned on in Project Settings → Build and Deployment (it is on by default).

What changed compared with the server setup (`docs/deployment.md`):

- **No `app.listen` on Vercel.** `apps/api/src/app.ts` is the app; `src/index.ts` only starts it locally.
- **Uploaded documents are stored in the database** (`documents.content`), because Vercel's disk is
  wiped. Uploads are limited to 3 MB (Vercel accepts request bodies up to 4.5 MB).
- **The daily check is a Vercel Cron job** (`apps/api/vercel.json`, 04:00 UTC = 09:00 Pakistan time)
  calling `GET /cron/daily-check` with `Authorization: Bearer $CRON_SECRET`. `npm run scheduler` is
  only needed when running on your own computer or server.
- **OAuth "state" tickets are signed**, not kept in memory, so "Connect" and its callback may run
  on different Vercel servers.

## Before the first deploy

```powershell
npm install                        # adds nothing new, but refreshes the lock file
npm run build
npm run db:generate -w @softrix/db # creates the migration for documents.content
npm run db:migrate                 # applies it to Neon (DATABASE_URL in .env)
```

## Environment variables

Set these in each project: Project → Settings → Environment Variables (Production).
Values come from your `.env`, except the ones marked **new**.

### API project (`apps/api`)

| Name | Value |
|---|---|
| `DATABASE_URL` | Neon connection string (same as `.env`) |
| `CREDENTIALS_ENCRYPTION_KEY` | same as `.env` — must match, or saved connections can't be decrypted |
| `SESSION_SECRET` | same as `.env` |
| `WEB_URL` | **new**: `https://<dashboard>.vercel.app` |
| `COOKIE_SECURE` | `true` |
| `QBO_CLIENT_ID`, `QBO_CLIENT_SECRET`, `QBO_ENVIRONMENT` | same as `.env` |
| `QBO_REDIRECT_URI` | **new**: `https://<dashboard>.vercel.app/api/auth/quickbooks/callback` |
| `QBO_IMPORT_FROM` | same as `.env` |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | same as `.env` |
| `GOOGLE_REDIRECT_URI` | **new**: `https://<dashboard>.vercel.app/api/auth/google/callback` |
| `LLM_API_KEY`, `LLM_MODEL`, `LLM_BASE_URL` | same as `.env` |
| `ARIBA_MODE` | `demo` |
| `DIAGNOSIS_CONFIDENCE_THRESHOLD`, `FIX_FOLLOW_UP_DAYS` | same as `.env` (optional) |
| `CRON_SECRET` | **new**: a long random string |

Never set `AUTH_DISABLED` on Vercel.

The redirect URIs point at the **dashboard** address (which forwards `/api/...` to the API),
so the login cookie comes along with the callback.

### Dashboard project (`apps/web`)

| Name | Value |
|---|---|
| `API_URL` | `https://<api>.vercel.app` (no trailing slash) |

## Allow the new redirect addresses

- **Intuit Developer** → your app → Development → Keys & credentials → Redirect URIs:
  add `https://<dashboard>.vercel.app/api/auth/quickbooks/callback`.
- **Google Cloud Console** → APIs & Services → Credentials → your OAuth client →
  Authorized redirect URIs: add `https://<dashboard>.vercel.app/api/auth/google/callback`.

Keep the `localhost` entries, so local development still works.

## After the first deploy

1. Log in on the dashboard address.
2. Connections → reconnect QuickBooks and Gmail once.
3. Run full check, and confirm the invoices and emails appear.
