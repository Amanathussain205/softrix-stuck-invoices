import { config } from "dotenv";
config({ path: "../../.env" });

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { Client } from "pg";

// npm run db:backup — saves every table of the database in DATABASE_URL to one JSON file
// in backups/ (kept out of git: it holds emails and encrypted connection tokens).
// The database is only read, never changed.
export const BACKUP_DIR = path.resolve("../../backups");

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set in .env");
  const local = /localhost|127\.0\.0\.1/.test(url);
  const client = new Client({
    connectionString: url,
    ssl: local ? undefined : { rejectUnauthorized: true },
    connectionTimeoutMillis: 20_000,
  });
  await client.connect();

  try {
    const { rows: tableRows } = await client.query(
      "select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by 1",
    );
    const backup: Record<string, unknown[]> = {};
    for (const { table_name: t } of tableRows) {
      const { rows } = await client.query(`select * from "${t}"`);
      backup[t] = rows;
      console.log(`${t}: ${rows.length} row(s)`);
    }

    await mkdir(BACKUP_DIR, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const file = path.join(BACKUP_DIR, `backup-${stamp}.json`);
    await writeFile(file, JSON.stringify({ createdAt: new Date().toISOString(), tables: backup }, null, 2));
    console.log(`\nBackup saved: ${file}`);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(`\nBackup failed: ${err.message}`);
  process.exit(1);
});
