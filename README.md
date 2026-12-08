# Stuck Invoice Assistant (QuickBooks ↔ SAP Ariba connector)

Softrix internship project. Finds overdue B2B invoices in QuickBooks, works out why they are stuck
(using the supplier's SAP Ariba account and Gmail), prepares a fix, and carries it out after the
supplier approves. See `Softrix Proposal.pdf` and `docs/`.

## Layout

```
apps/
  web/        Next.js (TypeScript) dashboard: approval queue, invoices, recovery stats, connections
  api/        TypeScript REST API used by the web app (auth, invoices, fixes, audit log)
  worker/     Background jobs: daily sync, investigate, diagnose, prepare fix, execute, recheck
packages/
  db/             Postgres schema, migrations, seed data
  shared/         Types and constants shared by all apps (invoice causes, fix types, statuses)
  integrations/   quickbooks/ (Accounting API), gmail/ (Gmail API), ariba/ (Playwright browser automation)
  diagnosis/      Rules engine + LLM classifier that labels each overdue invoice with a cause
  fixes/          One fix builder per cause (create in Ariba, resubmit, attach W-9, nudge approver, remind)
  security/       Credential encryption, OAuth token storage, audit-log helpers
infra/        docker-compose for local Postgres/Redis, deployment config
scripts/      One-off developer scripts
tests/e2e/    End-to-end tests of the full Identify → Track flow
docs/         Architecture, decisions, Ariba portal notes, interview notes
```

## Workflow mapped to code

| Step | Where |
|---|---|
| 1. Identify overdue invoices | `apps/worker/src/jobs/sync-quickbooks` + `packages/integrations/quickbooks` |
| 2. Investigate in Ariba + Gmail | `apps/worker/src/jobs/investigate` + `packages/integrations/ariba`, `gmail` |
| 3. Diagnose cause | `packages/diagnosis` |
| 4. Prepare fix | `packages/fixes` |
| 5. Supplier approves | `apps/web/src/app/(dashboard)/approvals` + `apps/api/src/routes/fixes` |
| 6. Act and track | `apps/worker/src/jobs/execute-fix`, `recheck-status` |

## Deployment

See [docs/deployment.md](docs/deployment.md): one server, Docker, automatic HTTPS.
