import { Router } from "express";
import { Db, connections, auditLog } from "@softrix/db";
import { encryptJson } from "@softrix/security";
import { qboConfigFromEnv, buildAuthorizeUrl, exchangeCodeForTokens } from "@softrix/quickbooks";
import { getCurrentSupplier } from "../../services/current-supplier";
import { issueState, consumeState, connectionsPageUrl } from "../../services/oauth-state";

export function quickbooksAuthRouter(db: Db): Router {
  const router = Router();
  const qbo = qboConfigFromEnv();
  const back = (result: "connected" | "error", message?: string) => connectionsPageUrl("quickbooks", result, message);

  // 1. Supplier clicks "Connect QuickBooks" → we send them to Intuit.
  router.get("/connect", (_req, res) => {
    res.redirect(buildAuthorizeUrl(qbo, issueState()));
  });

  // 2. Intuit sends them back here with a one-time code; we then return them to the dashboard.
  router.get("/callback", async (req, res) => {
    try {
      if (req.query.error) {
        res.redirect(back("error", `Connection cancelled: ${String(req.query.error)}`));
        return;
      }
      if (!consumeState(String(req.query.state ?? ""))) {
        res.redirect(back("error", "The connect link expired. Please try again."));
        return;
      }
      const code = String(req.query.code ?? "");
      const realmId = String(req.query.realmId ?? "");
      if (!code || !realmId) {
        res.redirect(back("error", "QuickBooks did not send a code and company ID."));
        return;
      }

      const tokens = await exchangeCodeForTokens(qbo, code, realmId);
      const supplier = await getCurrentSupplier(db);

      // Save (or replace) this supplier's QuickBooks connection, tokens encrypted.
      const values = {
        status: "ACTIVE" as const,
        accountLabel: realmId,
        encryptedCredentials: encryptJson(tokens),
        tokenExpiresAt: new Date(tokens.accessTokenExpiresAt),
      };
      await db
        .insert(connections)
        .values({ supplierId: supplier.id, provider: "QUICKBOOKS", ...values })
        .onConflictDoUpdate({ target: [connections.supplierId, connections.provider], set: values });

      await db.insert(auditLog).values({
        supplierId: supplier.id,
        actor: "SUPPLIER_USER",
        action: "QUICKBOOKS_CONNECTED",
        details: { realmId },
      });

      res.redirect(back("connected"));
    } catch (err) {
      console.error(err);
      res.redirect(back("error", "Something went wrong while connecting QuickBooks."));
    }
  });

  return router;
}
