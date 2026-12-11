import { and, eq, isNull, ne } from "drizzle-orm";
import { Db, invoices, purchaseOrders, evidence, auditLog } from "@softrix/db";
import { AribaInvoiceView, AribaPortal, aribaPortalFromEnv } from "./portal";

export interface AribaCheckResult {
  supplierId: string;
  mode: "demo" | "live";
  invoicesChecked: number;
  found: number;
  notFound: number;
  newEvidence: number;
}

const STATUS_TEXT: Record<AribaInvoiceView["status"], string> = {
  NOT_FOUND: "Not found",
  SENT: "Sent",
  AWAITING_APPROVAL: "Awaiting approval",
  ON_HOLD: "On hold",
  REJECTED: "Rejected",
  APPROVED: "Approved",
  PAID: "Paid",
};

// Turn what the portal shows into a sentence the diagnosis rules can read.
function describe(view: AribaInvoiceView, mode: string): { summary: string; excerpt: string } {
  const tag = mode === "demo" ? " (demo data)" : "";
  if (!view.found) {
    return {
      summary: `Ariba${tag}: invoice ${view.invoiceNumber} not found`,
      excerpt: `No record of invoice ${view.invoiceNumber} in the buyer's Ariba account.`,
    };
  }
  return {
    summary: `Ariba${tag}: status ${STATUS_TEXT[view.status]}`,
    excerpt: [`Ariba status: ${STATUS_TEXT[view.status]}.`, view.buyerComment].filter(Boolean).join("\n"),
  };
}

// Workflow step 2 (Investigate, Ariba half): look up every open invoice in Ariba
// and save what the portal shows as evidence.
export async function checkAribaForInvoices(
  db: Db,
  supplierId: string,
  portal: AribaPortal = aribaPortalFromEnv(),
): Promise<AribaCheckResult> {
  const open = await db
    .select({ id: invoices.id, invoiceNumber: invoices.invoiceNumber, poNumber: purchaseOrders.poNumber })
    .from(invoices)
    .leftJoin(purchaseOrders, eq(invoices.purchaseOrderId, purchaseOrders.id))
    .where(and(eq(invoices.supplierId, supplierId), ne(invoices.status, "RESOLVED"), isNull(invoices.archivedAt)));

  const result: AribaCheckResult = {
    supplierId,
    mode: portal.mode,
    invoicesChecked: open.length,
    found: 0,
    notFound: 0,
    newEvidence: 0,
  };

  for (const inv of open) {
    const view = await portal.lookupInvoice(inv.invoiceNumber, inv.poNumber);
    if (view.found) result.found++;
    else result.notFound++;

    if (view.aribaInvoiceId) {
      await db.update(invoices).set({ aribaInvoiceId: view.aribaInvoiceId }).where(eq(invoices.id, inv.id));
    }

    // One evidence row per status: if the status changes later, a new row is added.
    const { summary, excerpt } = describe(view, portal.mode);
    const inserted = await db
      .insert(evidence)
      .values({
        invoiceId: inv.id,
        source: "ARIBA_PORTAL",
        externalId: `${portal.mode}:${view.status}`,
        summary,
        excerpt,
        occurredAt: view.statusDate ?? new Date(),
      })
      .onConflictDoNothing()
      .returning({ id: evidence.id });
    result.newEvidence += inserted.length;
  }

  await db.insert(auditLog).values({ supplierId, actor: "SYSTEM", action: "ARIBA_CHECK", details: { ...result } });
  return result;
}
