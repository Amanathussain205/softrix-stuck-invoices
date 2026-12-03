import { config } from "dotenv";
config({ path: "../../.env" });

import { eq } from "drizzle-orm";
import { createDb, connections } from "@softrix/db";
import { syncQuickbooks } from "./index";

// Runs the QuickBooks sync once for every supplier with a QuickBooks connection.
// Later this becomes a daily scheduled job on the queue.
async function main() {
  const db = createDb();
  const qboConnections = await db.select().from(connections).where(eq(connections.provider, "QUICKBOOKS"));

  if (qboConnections.length === 0) {
    console.log("No QuickBooks connections yet. Start the API and open /auth/quickbooks/connect first.");
  }

  for (const conn of qboConnections) {
    try {
      const r = await syncQuickbooks(db, conn.supplierId);
      console.log(
        `Supplier ${r.supplierId}: ${r.overdueFound} overdue in QuickBooks, ` +
          `${r.newlyAdded} new, ${r.markedResolved} marked resolved.`,
      );
    } catch (err) {
      console.error(`Sync failed for supplier ${conn.supplierId}:`, err);
      process.exitCode = 1;
    }
  }

  await db.$client.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
