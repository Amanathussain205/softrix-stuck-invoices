import { PORT, WEB_URL } from "./config/env";
import express, { NextFunction, Request, Response } from "express";
import { createDb } from "@softrix/db";
import { quickbooksAuthRouter } from "./routes/auth/quickbooks";
import { googleAuthRouter } from "./routes/auth/google";
import { connectionsRouter } from "./routes/connections";
import { invoicesRouter } from "./routes/invoices";
import { auditRouter } from "./routes/audit";
import { fixesRouter } from "./routes/fixes";
import { pipelineRouter } from "./routes/pipeline";

const db = createDb();
const app = express();
app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

app.use("/auth/quickbooks", quickbooksAuthRouter(db));
app.use("/auth/google", googleAuthRouter(db));
app.use("/connections", connectionsRouter(db));
app.use("/invoices", invoicesRouter(db));
app.use("/audit", auditRouter(db));
app.use("/fixes", fixesRouter(db));
app.use("/pipeline", pipelineRouter(db));

// Any error thrown in a route ends up here and goes back as JSON.
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error(err);
  const message = err instanceof Error ? err.message : "Unexpected error";
  res.status(500).json({ error: message });
});

app.listen(PORT, () => {
  console.log(`API running on http://localhost:${PORT}`);
  console.log(`Dashboard expected at ${WEB_URL}`);
});
