import { and, eq, inArray, ne } from "drizzle-orm";
import { Db, connections, customers, invoices, fixes, auditLog } from "@softrix/db";
import { decryptJson, encryptJson } from "@softrix/security";
import { qboConfigFromEnv } from "./client/config";
import { QboTokens, refreshQboTokens, accessTokenExpiresSoon } from "./client/oauth";
import { fetchOverdueInvoices } from "./client/api";
import { mapQboInvoice } from "./mappers/invoice";

export interface SyncResult {
  supplierId: string;
  overdueFound: number;
  newlyAdded: number;
  markedResolved: number;
}

// Workflow step 1 (Identify): pull overdue invoices from QuickBooks into our database.
export async function syncQuickbooks(db: Db, supplierId: string): Promise<SyncResult> {
  const qbo = qboConfigFromEnv();

  const [conn] = await db
    .select()
    .from(connections)
    .where(and(eq(connections.supplierId, supplierId), eq(connections.provider, "QUICKBOOKS")));
  if (!conn) throw new Error(`Supplier ${supplierId} has no QuickBooks connection`);

  // 1. Get a working access token, refreshing it if it is about to expire.
  let tokens = decryptJson<QboTokens>(conn.encryptedCredentials);
  if (accessTokenExpiresSoon(tokens)) {
    try {
      tokens = await refreshQboTokens(qbo, tokens);
    } catch (err) {
      await db.update(connections).set({ status: "EXPIRED" }).where(eq(connections.id, conn.id));
      throw err;
    }
    await db
      .update(connections)
      .set({ encryptedCredentials: encryptJson(tokens), tokenExpiresAt: new Date(tokens.accessTokenExpiresAt) })
      .where(eq(connections.id, conn.id));
  }

  // 2. Ask QuickBooks for unpaid invoices past their due date.
  const overdue = (await fetchOverdueInvoices(qbo, tokens)).map(mapQboInvoice);
  const overdueIds = new Set(overdue.map((i) => i.quickbooksInvoiceId));

  // 3. Save each one (insert new, update existing; never reset an invoice's progress).
  const existingRows = await db
    .select({ qboId: invoices.quickbooksInvoiceId })
    .from(invoices)
    .where(eq(invoices.supplierId, supplierId));
  const existingIds = new Set(existingRows.map((r) => r.qboId));
  let newlyAdded = 0;

  for (const inv of overdue) {
    const [customer] = await db
      .insert(customers)
      .values({
        supplierId,
        quickbooksCustomerId: inv.customer.quickbooksCustomerId,
        name: inv.customer.name,
        email: inv.customer.email,
      })
      .onConflictDoUpdate({
        target: [customers.supplierId, customers.quickbooksCustomerId],
        set: { name: inv.customer.name, email: inv.customer.email },
      })
      .returning({ id: customers.id });

    await db
      .insert(invoices)
      .values({
        supplierId,
        customerId: customer.id,
        quickbooksInvoiceId: inv.quickbooksInvoiceId,
        invoiceNumber: inv.invoiceNumber,
        amount: inv.amount,
        currency: inv.currency,
        dueDate: inv.dueDate,
        lastSyncedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [invoices.supplierId, invoices.quickbooksInvoiceId],
        set: {
          customerId: customer.id,
          invoiceNumber: inv.invoiceNumber,
          amount: inv.amount,
          currency: inv.currency,
          dueDate: inv.dueDate,
          lastSyncedAt: new Date(),
        },
      });

    if (!existingIds.has(inv.quickbooksInvoiceId)) newlyAdded++;
  }

  // 4. Invoices we were tracking that are no longer overdue in QuickBooks have been paid.
  const stillOpen = await db
    .select({ id: invoices.id, qboId: invoices.quickbooksInvoiceId })
    .from(invoices)
    .where(and(eq(invoices.supplierId, supplierId), ne(invoices.status, "RESOLVED")));
  const nowPaid = stillOpen.filter((row) => !overdueIds.has(row.qboId));
  for (const row of nowPaid) {
    await db.update(invoices).set({ status: "RESOLVED" }).where(eq(invoices.id, row.id));
    // The money arrived: fixes still waiting for approval or on the to-do list aren't needed any more.
    // Without this, approving a leftover fix would move the paid invoice back to "Fix in progress".
    await db
      .update(fixes)
      .set({ status: "SUPERSEDED", error: "Not needed any more: the invoice was paid." })
      .where(and(eq(fixes.invoiceId, row.id), inArray(fixes.status, ["PENDING_APPROVAL", "APPROVED"])));
  }

  // 5. Record what happened.
  await db.update(connections).set({ status: "ACTIVE", lastCheckedAt: new Date() }).where(eq(connections.id, conn.id));
  const result: SyncResult = {
    supplierId,
    overdueFound: overdue.length,
    newlyAdded,
    markedResolved: nowPaid.length,
  };
  await db.insert(auditLog).values({
    supplierId,
    actor: "SYSTEM",
    action: "QUICKBOOKS_SYNC",
    details: { ...result },
  });

  return result;
}
