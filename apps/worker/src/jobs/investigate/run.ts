import { config } from "dotenv";
config({ path: "../../.env" });

import { eq } from "drizzle-orm";
import { createDb, connections } from "@softrix/db";
import { searchGmailForInvoices } from "@softrix/gmail";

// Investigate step, Gmail half: search every connected inbox for emails about open invoices.
// (The Ariba half will be added to this job later.)
async function main() {
  const db = createDb();
  const gmailConnections = await db.select().from(connections).where(eq(connections.provider, "GOOGLE"));

  if (gmailConnections.length === 0) {
    console.log("No Gmail connections yet. Connect Gmail on the dashboard's Connections page first.");
  }

  for (const conn of gmailConnections) {
    try {
      const r = await searchGmailForInvoices(db, conn.supplierId);
      console.log(
        `Supplier ${r.supplierId}: searched ${r.invoicesSearched} invoices, ` +
          `${r.emailsFound} emails found, ${r.newEvidence} new evidence saved.`,
      );
    } catch (err) {
      console.error(`Gmail search failed for supplier ${conn.supplierId}:`, err);
      process.exitCode = 1;
    }
  }

  await db.$client.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
