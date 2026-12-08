# One Dockerfile for every part of the app. docker-compose picks a part with `target:`.
#   api     Express API (port 4000)
#   web     Next.js dashboard (port 3000)
#   worker  daily automatic check (npm run scheduler)
#   migrate applies database migrations, then exits

# ---- 1. Install packages (cached until a package.json or the lock file changes) ----
FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/worker/package.json apps/worker/
COPY packages/shared/package.json packages/shared/
COPY packages/security/package.json packages/security/
COPY packages/db/package.json packages/db/
COPY packages/diagnosis/package.json packages/diagnosis/
COPY packages/fixes/package.json packages/fixes/
COPY packages/pipeline/package.json packages/pipeline/
COPY packages/integrations/ariba/package.json packages/integrations/ariba/
COPY packages/integrations/gmail/package.json packages/integrations/gmail/
COPY packages/integrations/quickbooks/package.json packages/integrations/quickbooks/
RUN npm ci --no-audit --no-fund

# ---- 2. Build the shared packages and the dashboard ----
FROM deps AS build
COPY . .
RUN npm run build
# The dashboard forwards /api/... to this address. Next.js fixes it at build time.
ARG API_URL=http://api:4000
ENV API_URL=$API_URL NEXT_TELEMETRY_DISABLED=1
RUN npm run build -w @softrix/web

# ---- 3. The parts that run ----
FROM build AS api
ENV DOCUMENTS_DIR=/app/storage/documents
WORKDIR /app/apps/api
EXPOSE 4000
CMD ["node", "--import", "tsx", "src/index.ts"]

FROM build AS worker
WORKDIR /app/apps/worker
CMD ["node", "--import", "tsx", "src/schedules/daily.ts"]

FROM build AS web
WORKDIR /app/apps/web
EXPOSE 3000
CMD ["npx", "--no-install", "next", "start", "-p", "3000"]

FROM build AS migrate
WORKDIR /app/packages/db
CMD ["npx", "--no-install", "drizzle-kit", "migrate"]
