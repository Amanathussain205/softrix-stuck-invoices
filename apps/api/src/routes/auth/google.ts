import { Router } from "express";
import { Db, connections, auditLog } from "@softrix/db";
import { encryptJson } from "@softrix/security";
import { googleConfigFromEnv, buildGoogleAuthorizeUrl, exchangeGoogleCode } from "@softrix/gmail";
import { getCurrentSupplier } from "../../services/current-supplier";
import { issueState, consumeState, connectionsPageUrl } from "../../services/oauth-state";

// "Login with Google" for read-only Gmail access.
export function googleAuthRouter(db: Db): Router {
  const router = Router();
  const google = googleConfigFromEnv();
  const back = (result: "connected" | "error", message?: string) => connectionsPageUrl("gmail", result, message);

  router.get("/connect", (_req, res) => {
    res.redirect(buildGoogleAuthorizeUrl(google, issueState()));
  });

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
      if (!code) {
        res.redirect(back("error", "Google did not send a code."));
        return;
      }

      const tokens = await exchangeGoogleCode(google, code);
      const supplier = await getCurrentSupplier(db);

      const values = {
        status: "ACTIVE" as const,
        accountLabel: tokens.email,
        encryptedCredentials: encryptJson(tokens),
        tokenExpiresAt: new Date(tokens.accessTokenExpiresAt),
      };
      await db
        .insert(connections)
        .values({ supplierId: supplier.id, provider: "GOOGLE", ...values })
        .onConflictDoUpdate({ target: [connections.supplierId, connections.provider], set: values });

      await db.insert(auditLog).values({
        supplierId: supplier.id,
        actor: "SUPPLIER_USER",
        action: "GMAIL_CONNECTED",
        details: { email: tokens.email },
      });

      res.redirect(back("connected"));
    } catch (err) {
      console.error(err);
      const message = err instanceof Error ? err.message : "Something went wrong while connecting Gmail.";
      res.redirect(back("error", message));
    }
  });

  return router;
}
