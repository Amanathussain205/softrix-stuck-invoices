import { Router } from "express";
import { eq } from "drizzle-orm";
import { Db, connections, suppliers } from "@softrix/db";
import { parseImportRange, previewImportRange, saveImportRange, syncQuickbooks } from "@softrix/quickbooks";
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

  // The time range of QuickBooks invoices the supplier wants in the app.
  // serverDefault is QBO_IMPORT_FROM, which applies while the supplier hasn't picked a range.
  router.get("/quickbooks/import-range", async (_req, res, next) => {
    try {
      const supplier = await getCurrentSupplier(db);
      const [row] = await db
        .select({ range: suppliers.qboImportRange })
        .from(suppliers)
        .where(eq(suppliers.id, supplier.id));
      res.json({ range: row?.range ?? null, serverDefault: process.env.QBO_IMPORT_FROM?.trim() || null });
    } catch (err) {
      next(err);
    }
  });

  // How many invoices a range would bring in or leave out. Saves and changes nothing.
  router.post("/quickbooks/import-range/preview", async (req, res, next) => {
    try {
      const supplier = await getCurrentSupplier(db);
      res.json(await previewImportRange(db, supplier.id, parseImportRange(req.body)));
    } catch (err) {
      next(err);
    }
  });

  // Save the range and fetch invoices with it straight away. Invoices outside it are hidden, not deleted.
  router.put("/quickbooks/import-range", async (req, res, next) => {
    try {
      const supplier = await getCurrentSupplier(db);
      res.json(await saveImportRange(db, supplier.id, parseImportRange(req.body)));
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
