import { Router } from "express";
import { eq } from "drizzle-orm";
import { Db, connections } from "@softrix/db";
import { syncQuickbooks } from "@softrix/quickbooks";
import { searchGmailForInvoices } from "@softrix/gmail";
import { checkAribaForInvoices } from "@softrix/ariba";
import { getCurrentSupplier } from "../../services/current-supplier";

export function connectionsRouter(db: Db): Router {
  const router = Router();

  // What the supplier has connected. Never sends credentials, only status.
  router.get("/", async (_req, res, next) => {
    try {
      const supplier = await getCurrentSupplier(db);
      const rows = await db
        .select({
          provider: connections.provider,
          status: connections.status,
          accountLabel: connections.accountLabel,
          lastCheckedAt: connections.lastCheckedAt,
          createdAt: connections.createdAt,
        })
        .from(connections)
        .where(eq(connections.supplierId, supplier.id));
      res.json(rows);
    } catch (err) {
      next(err);
    }
  });

  // "Sync now": pull overdue invoices from QuickBooks.
  router.post("/quickbooks/sync", async (_req, res, next) => {
    try {
      const supplier = await getCurrentSupplier(db);
      res.json(await syncQuickbooks(db, supplier.id));
    } catch (err) {
      next(err);
    }
  });

  // "Search now": look through Gmail for emails about each open invoice.
  router.post("/gmail/search", async (_req, res, next) => {
    try {
      const supplier = await getCurrentSupplier(db);
      res.json(await searchGmailForInvoices(db, supplier.id));
    } catch (err) {
      next(err);
    }
  });

  // "Check now": look up open invoices in Ariba (demo portal until there is an Ariba account).
  router.post("/ariba/check", async (_req, res, next) => {
    try {
      const supplier = await getCurrentSupplier(db);
      res.json(await checkAribaForInvoices(db, supplier.id));
    } catch (err) {
      next(err);
    }
  });

  return router;
}
