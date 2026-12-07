import { config } from "dotenv";
config({ path: "../../.env" });

import { createDb, suppliers } from "@softrix/db";
import { diagnoseInvoices } from "@softrix/diagnosis";

// Diagnose step: decide why each open invoice is stuck, using the evidence found so far.
async function main() {
  const db = createDb();
  const all = await db.select({ id: suppliers.id, name: suppliers.name }).from(suppliers);

  for (const s of all) {
    try {
      const r = await diagnoseInvoices(db, s.id);
      console.log(
        `${s.name}: checked ${r.invoicesChecked} invoices — ${r.diagnosed} diagnosed, ` +
          `${r.needsHuman} need a person, ${r.unchanged} unchanged.`,
      );
    } catch (err) {
      console.error(`Diagnose failed for supplier ${s.id}:`, err);
      process.exitCode = 1;
    }
  }

  await db.$client.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
