# Stuck Invoice Assistant

**A QuickBooks ↔ SAP Ariba connector that finds out *why* a B2B invoice hasn't been paid, and prepares the fix.**

[![Live demo](https://img.shields.io/badge/demo-softrix--stuck--invoices.vercel.app-0b1f3a)](https://softrix-stuck-invoices.vercel.app)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-000000?logo=nextdotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express-404D59?logo=express&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?logo=postgresql&logoColor=white)
![Drizzle](https://img.shields.io/badge/Drizzle_ORM-C5F74F?logo=drizzle&logoColor=black)

Built during my internship at **Softrix Technologies** (Faisalabad), Nov–Dec 2026.

---

## The problem

Small suppliers who sell to large companies often bill through **SAP Ariba**, while keeping their own books in **QuickBooks**.
When an invoice goes overdue, the answer to *"why haven't we been paid?"* is scattered across three places:
QuickBooks shows it's overdue, Ariba shows its status (rejected? waiting for approval? never created?),
and the buyer's emails explain the rest (missing W-9, wrong PO number, a disputed amount).

Someone has to check all three by hand, invoice by invoice. Existing tools sync invoices between systems;
none of them **diagnose why an invoice is stuck and tell the supplier what to do next**. That gap is this project.

## What it does

1. **Identify:** pulls overdue invoices from QuickBooks (OAuth 2.0, supplier picks the date range to import).
2. **Investigate:** collects evidence from the supplier's Gmail (read-only OAuth) and their Ariba account.
3. **Diagnose:** labels each invoice with one of 7 causes:
   `NOT_IN_ARIBA` · `REJECTED_IN_ARIBA` · `MISSING_DOCUMENT` · `PENDING_APPROVAL` · `APPROVED_NOT_PAID` · `DISPUTED` · `UNKNOWN`
   A rules engine runs first; an LLM is only asked when the rules aren't confident, and every quote it gives is checked against the real evidence.
4. **Prepare a fix:** a step-by-step checklist per cause, with a ready-to-send email to the buyer (saved as a Gmail draft).
5. **Supplier approves:** nothing happens without approval. The supplier can correct the cause or edit the fix first.
6. **Track:** a daily scheduled check follows up on open fixes and marks invoices paid when the money arrives. Every action goes into an audit log.

## Tech stack

| Layer | Tech |
|---|---|
| Frontend | Next.js (App Router), TypeScript, Tailwind CSS, IBM Plex Sans, light/dark theme, Web Animations API |
| Backend | Express REST API (TypeScript), background worker + daily scheduler |
| Database | PostgreSQL (Neon), Drizzle ORM with versioned migrations |
| Integrations | QuickBooks Online Accounting API, Gmail API (read + compose), SAP Ariba (demo portal, see below) |
| AI | LLM through OpenRouter (default `gpt-4o-mini`), used only as a fallback to the rules engine |
| Security | AES-256-GCM encryption for stored OAuth tokens, hashed supplier passwords, session cookies, audit log |
| Deploy | Vercel (dashboard + API as two projects from one repo); Docker + Caddy setup also included |
| Tests | Unit tests for the diagnosis and fix engines, full workspace type-check |

## Architecture

npm workspaces monorepo:

```
apps/
  web/        Next.js dashboard: invoices, approvals, documents, connections, pricing, audit log
  api/        Express REST API (auth, invoices, fixes, documents, audit log)
  worker/     Jobs: sync QuickBooks → investigate → diagnose → prepare fix → follow up
packages/
  shared/         Types and constants (invoice causes, fix types, statuses)
  db/             Drizzle schema, migrations, seed + maintenance tools
  integrations/   quickbooks/, gmail/, ariba/
  diagnosis/      Rules engine + LLM classifier
  fixes/          One fix builder per cause
  pipeline/       Runs the full check end to end
  security/       Token encryption and auth helpers
infra/        docker-compose (local Postgres) and production Docker + Caddy
docs/         Deployment guides and project notes
```

| Step | Code |
|---|---|
| Identify overdue invoices | `packages/integrations/quickbooks`, `apps/worker` |
| Investigate | `packages/integrations/gmail`, `packages/integrations/ariba` |
| Diagnose | `packages/diagnosis` |
| Prepare fix | `packages/fixes` |
| Approve | `apps/web/src/app/(dashboard)/approvals`, `apps/api` |
| Track | `packages/pipeline`, `npm run scheduler` |

## About the Ariba part

SAP Ariba has no free buyer sandbox, and the public SAP API sandbox had no usable invoice data.
So Ariba runs in **demo mode** (`ARIBA_MODE=demo`): a mock portal returns realistic statuses so the full flow can be shown end to end.
QuickBooks (Intuit sandbox company) and Gmail are **real** OAuth connections. Real Ariba automation is planned once a pilot supplier with a live Ariba account is available.

## Run it locally

Requires Node 20+, npm and Docker Desktop (or a Neon database URL).

```bash
git clone https://github.com/Amanathussain205/softrix-stuck-invoices.git
cd softrix-stuck-invoices
npm install
cp .env.example .env          # fill in QuickBooks, Google and LLM keys
npm run db:up                 # local Postgres on port 5433 (skip if using Neon)
npm run db:migrate
npm run dev:api               # http://localhost:4000
npm run dev:web               # http://localhost:3000
```

Useful scripts: `npm run pipeline` (full check), `npm run scheduler` (daily check), `npm test`, `npm run typecheck`,
`npm run create-supplier`, `npm run set-password`.

Deployment: see [docs/vercel-deployment.md](docs/vercel-deployment.md) and [docs/deployment.md](docs/deployment.md).

## What I learned

- Designing OAuth 2.0 flows for two providers and storing tokens safely (encrypted at rest).
- Combining a deterministic rules engine with an LLM, and guarding the LLM against made-up answers.
- Keeping a human in the loop: nothing is sent or changed without the supplier's approval.
- Structuring a TypeScript monorepo with shared types across frontend, API and worker.

## Roadmap

- [ ] Real Ariba automation with a pilot supplier
- [ ] Payments for the Starter / Growth / Enterprise plans
- [ ] Screenshots and a short demo video

## Author

**Amanat Hussain**, BS Artificial Intelligence, Superior University
GitHub: [@Amanathussain205](https://github.com/Amanathussain205)
