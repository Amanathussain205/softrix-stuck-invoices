import { config } from "dotenv";
config({ path: "../../.env" });

import { createDb, suppliers } from "@softrix/db";
import { runFullCheck } from "@softrix/pipeline";

// The daily job: run the whole workflow for every supplier.
// Schedule it once a day (e.g. Windows Task Scheduler or cron: `npm run pipeline`).
async function main() {
  const db = createDb();
  const all = await db.select({ id: suppliers.id, name: suppliers.name }).from(suppliers);

  for (const s of all) {
    console.log(`\n${s.name}`);
    const steps = await runFullCheck(db, s.id);
    for (const step of steps) {
      console.log(`  ${step.status.padEnd(7)} ${step.step}: ${step.message}`);
      if (step.status === "failed") process.exitCode = 1;
    }
  }

  await db.$client.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
