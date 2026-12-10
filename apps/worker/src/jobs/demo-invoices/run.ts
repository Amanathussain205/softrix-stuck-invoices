import { config } from "dotenv";
config({ path: "../../.env" });

import { eq } from "drizzle-orm";
import { createDb, connections } from "@softrix/db";
import { decryptJson, encryptJson } from "@softrix/security";
import { accessTokenExpiresSoon, qboApiBaseUrl, qboConfigFromEnv, refreshQboTokens, type QboTokens } from "@softrix/quickbooks";

// Creates overdue demo invoices in the QuickBooks sandbox, one for each cause the tool can find.
// The demo Ariba portal (packages/integrations/ariba/src/portal.ts) has a matching answer for each number,
// so "Run full check" finds them, diagnoses them and prepares a fix, like real invoices.
// Safe to run again: an invoice number that already exists is skipped.
// Run: npm run demo:invoices
const DEMO = [
  { doc: "2041", amount: 9140, daysOverdue: 18, note: "Consulting hours, October (buyer disputes the hours)" },
  { doc: "2042", amount: 12400, daysOverdue: 26, note: "Site installation (buyer needs insurance certificate)" },
  { doc: "2043", amount: 7920, daysOverdue: 34, note: "Hardware supply (rejected: amount vs PO)" },
  { doc: "2044", amount: 18600, daysOverdue: 12, note: "Quarterly maintenance (approved, not paid)" },
  { doc: "2045", amount: 4850, daysOverdue: 41, note: "Training workshop (never created in Ariba)" },
  { doc: "2046", amount: 3275, daysOverdue: 9, note: "Support retainer (waiting for approval)" },
];

const MINOR = "minorversion=75";
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

async function main() {
  const db = createDb();
  const qbo = qboConfigFromEnv();
  const [conn] = await db.select().from(connections).where(eq(connections.provider, "QUICKBOOKS"));
  if (!conn) throw new Error("No QuickBooks connection. Connect QuickBooks on the Connections page first.");

  let tokens = decryptJson<QboTokens>(conn.encryptedCredentials);
  if (accessTokenExpiresSoon(tokens)) {
    tokens = await refreshQboTokens(qbo, tokens);
    await db
      .update(connections)
      .set({ encryptedCredentials: encryptJson(tokens), tokenExpiresAt: new Date(tokens.accessTokenExpiresAt) })
      .where(eq(connections.id, conn.id));
  }

  const base = `${qboApiBaseUrl(qbo)}/v3/company/${tokens.realmId}`;
  const headers = { Authorization: `Bearer ${tokens.accessToken}`, Accept: "application/json", "Content-Type": "application/json" };
  const query = async <T>(entity: string, sql: string): Promise<T[]> => {
    const res = await fetch(`${base}/query?query=${encodeURIComponent(sql)}&${MINOR}`, { headers });
    if (!res.ok) throw new Error(`QuickBooks query failed (${res.status}): ${await res.text()}`);
    const data = (await res.json()) as { QueryResponse?: Record<string, T[]> };
    return data.QueryResponse?.[entity] ?? [];
  };

  // The sandbox company comes with customers and service items; use the first few.
  const customers = await query<{ Id: string; DisplayName: string }>("Customer", "SELECT * FROM Customer WHERE Active = true MAXRESULTS 6");
  const items =
    (await query<{ Id: string; Name: string }>("Item", "SELECT * FROM Item WHERE Type = 'Service' MAXRESULTS 1")).concat(
      await query<{ Id: string; Name: string }>("Item", "SELECT * FROM Item MAXRESULTS 1"),
    );
  if (customers.length === 0 || items.length === 0) throw new Error("The sandbox has no customers or items to invoice.");
  const item = items[0];

  for (const [i, d] of DEMO.entries()) {
    const existing = await query("Invoice", `SELECT Id FROM Invoice WHERE DocNumber = '${d.doc}'`);
    if (existing.length > 0) {
      console.log(`Invoice ${d.doc} already exists, skipped.`);
      continue;
    }
    const customer = customers[i % customers.length];
    const body = {
      DocNumber: d.doc,
      TxnDate: day(-(d.daysOverdue + 30)), // issued on Net 30 terms, so it's now overdue
      DueDate: day(-d.daysOverdue),
      CustomerRef: { value: customer.Id },
      PrivateNote: "Demo invoice for the Stuck Invoice Assistant",
      Line: [
        {
          Amount: d.amount,
          Description: d.note,
          DetailType: "SalesItemLineDetail",
          SalesItemLineDetail: { ItemRef: { value: item.Id }, Qty: 1, UnitPrice: d.amount },
        },
      ],
    };
    const res = await fetch(`${base}/invoice?${MINOR}`, { method: "POST", headers, body: JSON.stringify(body) });
    if (!res.ok) {
      console.error(`Invoice ${d.doc} failed (${res.status}): ${await res.text()}`);
      process.exitCode = 1;
      continue;
    }
    const saved = ((await res.json()) as { Invoice: { DocNumber?: string } }).Invoice;
    if (saved.DocNumber !== d.doc) {
      console.warn(`Invoice saved as number ${saved.DocNumber}, not ${d.doc}. Turn on "Custom transaction numbers" in QuickBooks settings.`);
    }
    console.log(`Created invoice ${d.doc} for ${customer.DisplayName}: $${d.amount.toLocaleString("en-US")}, ${d.daysOverdue} days overdue.`);
  }

  console.log('\nDone. Open the dashboard and click "Run full check".');
  await db.$client.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
