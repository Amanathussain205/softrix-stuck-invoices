import { and, eq, inArray, isNull, ne } from "drizzle-orm";
import { Db, connections, customers, invoices, fixes, auditLog, suppliers } from "@softrix/db";
import { decryptJson, encryptJson } from "@softrix/security";
import type { ImportRangeSetting } from "@softrix/shared";
import { QboConfig, qboConfigFromEnv } from "./client/config";
import { QboTokens, refreshQboTokens, accessTokenExpiresSoon } from "./client/oauth";
import { fetchInvoicesByIds, fetchOverdueInvoices } from "./client/api";
import { mapQboInvoice } from "./mappers/invoice";
import { importRangeCondition } from "./import-range";

export interface SyncResult {
  supplierId: string;
  overdueFound: number;
  newlyAdded: number;
  markedResolved: number;
  hidden: number; // still unpaid in QuickBooks, but outside the chosen time range (or no longer overdue)
}

// A working QuickBooks access token for this supplier, refreshed if it is about to expire.
async function qboSession(db: Db, supplierId: string): Promise<{ qbo: QboConfig; tokens: QboTokens; connectionId: string }> {
  const qbo = qboConfigFromEnv();
  const [conn] = await db
    .select()
    .from(connections)
    .where(and(eq(connections.supplierId, supplierId), eq(connections.provider, "QUICKBOOKS")));
  if (!conn) throw new Error(`Supplier ${supplierId} has no QuickBooks connection`);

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
  return { qbo, tokens, connectionId: conn.id };
}

async function savedImportRange(db: Db, supplierId: string): Promise<ImportRangeSetting | null> {
  const [row] = await db
    .select({ range: suppliers.qboImportRange })
    .from(suppliers)
    .where(eq(suppliers.id, supplierId));
  return row?.range ?? null;
}

// Open invoices the supplier can see right now (not paid, not hidden).
async function visibleOpenInvoices(db: Db, supplierId: string) {
  return db
    .select({ id: invoices.id, qboId: invoices.quickbooksInvoiceId })
    .from(invoices)
    .where(and(eq(invoices.supplierId, supplierId), ne(invoices.status, "RESOLVED"), isNull(invoices.archivedAt)));
}

// Workflow step 1 (Identify): pull overdue invoices from QuickBooks into our database,
// limited to the time range the supplier picked on the Connections page.
export async function syncQuickbooks(db: Db, supplierId: string): Promise<SyncResult> {
  // 1. Get a working access token.
  const { qbo, tokens, connectionId } = await qboSession(db, supplierId);

  // 2. Ask QuickBooks for unpaid invoices past their due date, within the chosen range.
  const range = await savedImportRange(db, supplierId);
  const condition = importRangeCondition(range, qbo.importFrom);
  const overdue = (await fetchOverdueInvoices(qbo, tokens, condition)).map(mapQboInvoice);
  const overdueIds = new Set(overdue.map((i) => i.quickbooksInvoiceId));

  // 3. Save each one (insert new, update existing; never reset an invoice's progress).
  //    An invoice that was hidden before and is back in range shows up again, with its history.
  const shownBefore = new Set((await visibleOpenInvoices(db, supplierId)).map((r) => r.qboId));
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
          archivedAt: null,
          lastSyncedAt: new Date(),
        },
      });

    if (!shownBefore.has(inv.quickbooksInvoiceId)) newlyAdded++;
  }

  // 4. Invoices we were showing that QuickBooks didn't return this time. Ask QuickBooks about
  //    each one: paid (or deleted) → mark it paid here; still unpaid → it is only outside the
  //    chosen range (or not overdue any more), so hide it instead of calling it paid.
  const missing = (await visibleOpenInvoices(db, supplierId)).filter((row) => !overdueIds.has(row.qboId));
  const now = missing.length ? await fetchInvoicesByIds(qbo, tokens, missing.map((r) => r.qboId)) : [];
  const balanceNow = new Map(now.map((i) => [i.Id, i.Balance]));

  let markedResolved = 0;
  let hidden = 0;
  for (const row of missing) {
    const balance = balanceNow.get(row.qboId);
    if (balance !== undefined && balance > 0) {
      await db.update(invoices).set({ archivedAt: new Date() }).where(eq(invoices.id, row.id));
      hidden++;
      continue;
    }
    await db.update(invoices).set({ status: "RESOLVED" }).where(eq(invoices.id, row.id));
    // The money arrived: fixes still waiting for approval or on the to-do list aren't needed any more.
    // Without this, approving a leftover fix would move the paid invoice back to "Fix in progress".
    await db
      .update(fixes)
      .set({ status: "SUPERSEDED", error: "Not needed any more: the invoice was paid." })
      .where(and(eq(fixes.invoiceId, row.id), inArray(fixes.status, ["PENDING_APPROVAL", "APPROVED"])));
    markedResolved++;
  }

  // 5. Record what happened.
  await db.update(connections).set({ status: "ACTIVE", lastCheckedAt: new Date() }).where(eq(connections.id, connectionId));
  const result: SyncResult = {
    supplierId,
    overdueFound: overdue.length,
    newlyAdded,
    markedResolved,
    hidden,
  };
  await db.insert(auditLog).values({
    supplierId,
    actor: "SYSTEM",
    action: "QUICKBOOKS_SYNC",
    details: { ...result },
  });

  return result;
}

export interface ImportRangePreview {
  inRange: number; // overdue invoices QuickBooks has in this range
  newToApp: number; // of those, not shown in the app yet
  leaving: number; // shown in the app now but outside this range (hidden, or marked paid if paid)
}

// What a range would do, without saving it or changing anything.
export async function previewImportRange(
  db: Db,
  supplierId: string,
  range: ImportRangeSetting,
): Promise<ImportRangePreview> {
  const { qbo, tokens } = await qboSession(db, supplierId);
  const list = await fetchOverdueInvoices(qbo, tokens, importRangeCondition(range, qbo.importFrom));
  const inRangeIds = new Set(list.map((i) => i.Id));
  const shown = await visibleOpenInvoices(db, supplierId);
  const shownIds = new Set(shown.map((r) => r.qboId));
  return {
    inRange: list.length,
    newToApp: list.filter((i) => !shownIds.has(i.Id)).length,
    leaving: shown.filter((r) => !inRangeIds.has(r.qboId)).length,
  };
}

// Save the supplier's range and bring in invoices with it straight away.
export async function saveImportRange(db: Db, supplierId: string, range: ImportRangeSetting): Promise<SyncResult> {
  await db.update(suppliers).set({ qboImportRange: range }).where(eq(suppliers.id, supplierId));
  await db.insert(auditLog).values({
    supplierId,
    actor: "SUPPLIER_USER",
    action: "QUICKBOOKS_IMPORT_RANGE_CHANGED",
    details: { ...range },
  });
  return syncQuickbooks(db, supplierId);
}
