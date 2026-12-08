# Deployment

The whole app runs on **one Linux server** with Docker. Six containers start together:

| Container | What it does |
|-----------|--------------|
| `caddy` | The front door. The only part open to the internet (ports 80/443). Gets the HTTPS certificate by itself. |
| `web` | The dashboard (Next.js). Forwards `/api/...` to the API inside the server. |
| `api` | The Express API. Not reachable from outside directly. |
| `worker` | Runs the full check once a day (`DAILY_CHECK_AT`). |
| `postgres` | The database. Data is kept in a Docker volume. |
| `migrate` | Updates the database structure on every start, then stops. |

Uploaded documents (W-9s) are kept in the `documents` volume, so they survive restarts and updates.

## What you need

- A server with **2 GB RAM or more**, Ubuntu 22.04/24.04 (for example DigitalOcean, Hetzner, AWS Lightsail).
- A **domain or subdomain**, e.g. `invoices.yourcompany.com`, with a DNS **A record** pointing to the server's IP.
- Docker on the server: `curl -fsSL https://get.docker.com | sh`

## First deployment

```bash
# 1. Get the code
git clone https://github.com/Amanathussain205/softrix-stuck-invoices.git
cd softrix-stuck-invoices

# 2. Settings
cp .env.production.example .env.production
nano .env.production        # fill in DOMAIN, WEB_URL, POSTGRES_PASSWORD, keys, redirect URIs

# Make the two secret keys (run once for each, paste the output into .env.production):
docker run --rm node:22-slim node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"

# 3. Build and start everything (first build takes a few minutes)
docker compose -f infra/docker-compose.prod.yml --env-file .env.production up -d --build

# 4. Create the first login
docker compose -f infra/docker-compose.prod.yml --env-file .env.production exec api \
  node --import tsx src/scripts/create-supplier.ts "Company name" owner@company.com "a long password"
```

Open `https://<your domain>` and log in.

If Node.js is installed on the server, the short versions work too: `npm run prod:up`, `npm run prod:logs`, `npm run prod:down`.

## Update the OAuth redirect addresses

Logins with QuickBooks and Google come back to your domain, so add the new addresses:

- **Intuit Developer** (your app → Keys & credentials → Redirect URIs):
  `https://<your domain>/api/auth/quickbooks/callback`
- **Google Cloud Console** (Google Auth Platform → Clients → your client → Authorized redirect URIs):
  `https://<your domain>/api/auth/google/callback`

Use the same addresses for `QBO_REDIRECT_URI` and `GOOGLE_REDIRECT_URI` in `.env.production`.
Then reconnect QuickBooks and Gmail on the Connections page.

For real customers' QuickBooks, Intuit needs **production keys** (`QBO_ENVIRONMENT=production`), and Google needs the app to be **verified** for Gmail permissions. Until then, keep the sandbox company and the Google test users.

## Everyday commands

All from the repo folder on the server:

```bash
# See what's running / follow the logs
docker compose -f infra/docker-compose.prod.yml --env-file .env.production ps
docker compose -f infra/docker-compose.prod.yml --env-file .env.production logs -f --tail=100

# Deploy a new version (after pushing to GitHub)
git pull
docker compose -f infra/docker-compose.prod.yml --env-file .env.production up -d --build

# Change a password
docker compose -f infra/docker-compose.prod.yml --env-file .env.production exec api \
  node --import tsx src/scripts/set-password.ts owner@company.com "new long password"

# Database backup (do this daily, keep copies off the server)
docker compose -f infra/docker-compose.prod.yml --env-file .env.production exec -T postgres \
  pg_dump -U softrix softrix > backup-$(date +%F).sql
```

## Safety checklist

- `.env.production` stays on the server only (it is in `.gitignore`).
- `COOKIE_SECURE=true` and `AUTH_DISABLED=false`.
- Keep `CREDENTIALS_ENCRYPTION_KEY` safe: without it, the saved QuickBooks and Gmail connections can't be read.
- Only ports 22, 80 and 443 open on the server firewall.
