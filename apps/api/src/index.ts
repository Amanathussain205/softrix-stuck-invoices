import { PORT } from "./config/env";
import express from "express";
import { createDb } from "@softrix/db";
import { quickbooksAuthRouter } from "./routes/auth/quickbooks";

const db = createDb();
const app = express();

app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

app.use("/auth/quickbooks", quickbooksAuthRouter(db));

app.listen(PORT, () => {
  console.log(`API running on http://localhost:${PORT}`);
  console.log(`Connect QuickBooks: http://localhost:${PORT}/auth/quickbooks/connect`);
});
