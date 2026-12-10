import { config } from "dotenv";
config({ path: "../../.env" });

import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import { Client } from "pg";

// npm run db:clear-invoices -- --yes
// Deletes every invoice and everything attached to it (evidence emails, diagnoses, fixes,
// their activity-log entries), plus purchase orders and customers (the next QuickBooks sync
// brings customers back). Suppliers, logins, QuickBooks/Gmail connections and uploaded
// documents are kept. Refuses to run without a backup from the last 2 hours (npm run db:backup).
const BACKUP_DIR = path.resolve("../../backups");
const MAX_BACKUP_AGE_MS = 2 * 60 * 60 * 1000;

async function latestBackupAge(): Promise<number | null> {
  const files = await readdir(BACKUP_DIR).catch(() => [] as string[]);
  let newest: number | null = null;
  for (const f of files.filter((f) => f.startsWith("backup-") && f.endsWith(".json"))) {
    const { mtimeMs } = await stat(path.join(BACKUP_DIR, f));
    if (newest === null || mtimeMs > newest) newest = mtimeMs;
  }
  return newest === null ? null : Date.now() - newest;
}

async function main() {
  if (!process.argv.includes("--yes")) {
    throw new Error("This permanently deletes all invoices. Run: npm run db:clear-invoices -- --yes");
  }
  const age = await latestBackupAge();
  if (age === null || age > MAX_BACKUP_AGE_MS) {
    throw new Error("No backup from the last 2 hours in backups/. Run npm run db:backup first.");
  }

  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set in .env");
  const local = /localhost|127\.0\.0\.1/.test(url);
  const client = new Client({
    connectionString: url,
    ssl: local ? undefined : { rejectUnauthorized: true },
    connectionTimeoutMillis: 20_000,
  });
  await client.connect();

  await client.query("begin");
  try {
    const counts: Record<string, number> = {};
    const run = async (label: string, sql: string) => {
      const res = await client.query(sql);
      counts[label] = res.rowCount ?? 0;
    };
    // Children first, so nothing is left pointing at a deleted invoice.
    await run("activity log entries", "delete from audit_log where invoice_id is not null");
    await run("fixes", "delete from fixes");
    await run("diagnoses", "delete from diagnoses");
    await run("evidence", "delete from evidence");
    await run("invoices", "delete from invoices");
    await run("purchase orders", "delete from purchase_orders");
    await run("customers", "delete from customers");
    await client.query("commit");

    for (const [label, n] of Object.entries(counts)) console.log(`${label}: ${n} deleted`);
    console.log("\nDone. The app has no invoices now. Suppliers, logins and connections were kept.");
  } catch (err) {
    await client.query("rollback");
    throw err;
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(`\nNothing was deleted: ${err.message}`);
  process.exit(1);
});
