import { randomBytes } from "crypto";
import { Router } from "express";
import { eq } from "drizzle-orm";
import { Db, suppliers, connections, auditLog } from "@softrix/db";
import { encryptJson } from "@softrix/security";
import { qboConfigFromEnv, buildAuthorizeUrl, exchangeCodeForTokens } from "@softrix/quickbooks";
import { DEMO_SUPPLIER_EMAIL } from "../../config/env";

// "state" is a random ticket we hand out on /connect and check on /callback,
// so nobody can fake a callback. Kept in memory for now (fine for local dev).
const pendingStates = new Map<string, number>();
const STATE_TTL_MS = 10 * 60 * 1000;

export function quickbooksAuthRouter(db: Db): Router {
  const router = Router();
  const qbo = qboConfigFromEnv();

  // 1. Supplier clicks "Connect to QuickBooks" → we send them to Intuit.
  router.get("/connect", (_req, res) => {
    const state = randomBytes(16).toString("hex");
    pendingStates.set(state, Date.now());
    res.redirect(buildAuthorizeUrl(qbo, state));
  });

  // 2. Intuit sends them back here with a one-time code.
  router.get("/callback", async (req, res) => {
    try {
      const code = String(req.query.code ?? "");
      const state = String(req.query.state ?? "");
      const realmId = String(req.query.realmId ?? "");

      if (req.query.error) {
        res.status(400).send(`QuickBooks connection was cancelled: ${String(req.query.error)}`);
        return;
      }
      const issuedAt = pendingStates.get(state);
      pendingStates.delete(state);
      if (!issuedAt || Date.now() - issuedAt > STATE_TTL_MS) {
        res.status(400).send("This connect link has expired. Start again from /auth/quickbooks/connect.");
        return;
      }
      if (!code || !realmId) {
        res.status(400).send("QuickBooks did not send a code and company ID.");
        return;
      }

      const tokens = await exchangeCodeForTokens(qbo, code, realmId);

      const [supplier] = await db.select().from(suppliers).where(eq(suppliers.email, DEMO_SUPPLIER_EMAIL));
      if (!supplier) {
        res.status(500).send(`Demo supplier ${DEMO_SUPPLIER_EMAIL} not found. Run the db seed first.`);
        return;
      }

      // Save (or replace) this supplier's QuickBooks connection, tokens encrypted.
      await db
        .insert(connections)
        .values({
          supplierId: supplier.id,
          provider: "QUICKBOOKS",
          status: "ACTIVE",
          accountLabel: realmId,
          encryptedCredentials: encryptJson(tokens),
          tokenExpiresAt: new Date(tokens.accessTokenExpiresAt),
        })
        .onConflictDoUpdate({
          target: [connections.supplierId, connections.provider],
          set: {
            status: "ACTIVE",
            accountLabel: realmId,
            encryptedCredentials: encryptJson(tokens),
            tokenExpiresAt: new Date(tokens.accessTokenExpiresAt),
          },
        });

      await db.insert(auditLog).values({
        supplierId: supplier.id,
        actor: "SUPPLIER_USER",
        action: "QUICKBOOKS_CONNECTED",
        details: { realmId },
      });

      res.send(
        `<h2>QuickBooks connected ✅</h2><p>Company ID: ${realmId}</p>` +
          `<p>Now run <code>npm run sync:qbo</code> to pull overdue invoices.</p>`,
      );
    } catch (err) {
      console.error(err);
      res.status(500).send("Something went wrong while connecting QuickBooks. Check the API terminal.");
    }
  });

  return router;
}
