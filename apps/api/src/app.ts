// The Express app with every route. Started by src/index.ts on your computer
// (npm run dev:api) and by api/index.ts on Vercel, where there is no app.listen.
import "./config/env"; // loads .env first (no-op on Vercel, where settings come from the project)
import express, { NextFunction, Request, Response } from "express";
import { createDb } from "@softrix/db";
import { quickbooksAuthRouter } from "./routes/auth/quickbooks";
import { googleAuthRouter } from "./routes/auth/google";
import { connectionsRouter } from "./routes/connections";
import { invoicesRouter } from "./routes/invoices";
import { auditRouter } from "./routes/audit";
import { fixesRouter } from "./routes/fixes";
import { pipelineRouter } from "./routes/pipeline";
import { documentsRouter } from "./routes/documents";
import { sessionRouter } from "./routes/auth/session";
import { billingRouter } from "./routes/billing";
import { cronRouter } from "./routes/cron";
import { requireLogin } from "./services/session";

const db = createDb();
const app = express();
app.set("trust proxy", 1); // behind the Next.js proxy / a host's load balancer: use the real visitor address

// JSON bodies are read before the login check. Uploads carry the file in the body,
// so /documents may send up to 8 MB; everything else keeps the 100 KB default.
const smallJson = express.json();
const uploadJson = express.json({ limit: "8mb" });
app.use((req, res, next) => (req.path.startsWith("/documents") ? uploadJson : smallJson)(req, res, next));

app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

// Log in / log out work without a session; every route below needs one.
app.use("/auth/session", sessionRouter(db));
app.use("/cron", cronRouter(db)); // checks its own secret instead of a login
app.use(requireLogin);

app.use("/documents", documentsRouter(db));
app.use("/auth/quickbooks", quickbooksAuthRouter(db));
app.use("/auth/google", googleAuthRouter(db));
app.use("/connections", connectionsRouter(db));
app.use("/invoices", invoicesRouter(db));
app.use("/audit", auditRouter(db));
app.use("/fixes", fixesRouter(db));
app.use("/pipeline", pipelineRouter(db));
app.use("/billing", billingRouter(db));

// Unknown addresses answer 404 as JSON (not an HTML page).
app.use((_req, res) => {
  res.status(404).json({ error: "Not found" });
});

// Any error thrown in a route ends up here and goes back as JSON.
// Errors the user caused carry a `status` (404, 409, ...). Database errors are
// logged in full here but never sent to the browser, so no SQL or IDs leak out.
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const status =
    typeof (err as { status?: unknown })?.status === "number" ? (err as { status: number }).status : 500;
  if (status >= 500) console.error(err);

  let message = err instanceof Error ? err.message : "Unexpected error";
  if (status >= 500 && /^Failed query|ECONNREFUSED|relation .* does not exist|password authentication/i.test(message)) {
    message = "Database error. Check the API terminal for details (is Postgres running?).";
  }
  res.status(status).json({ error: message });
});

export default app;
