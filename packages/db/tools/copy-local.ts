import { config } from "dotenv";
config({ path: "../../.env" });

import { Client } from "pg";

// npm run db:copy-local — copies everything from the local Docker database into the
// database in DATABASE_URL (Neon), so QuickBooks/Gmail connections, invoices, fixes
// and the supplier login all carry over. Run npm run db:migrate first.
// The local database is only read, never changed.
const LOCAL_URL = process.env.LOCAL_DATABASE_URL ?? "postgres://softrix:softrix@localhost:5433/softrix";

async function main() {
  const targetUrl = process.env.DATABASE_URL;
  if (!targetUrl) throw new Error("DATABASE_URL is not set in .env");
  if (/localhost|127\.0\.0\.1/.test(targetUrl)) {
    throw new Error("DATABASE_URL still points at the local database. Switch it to Neon in .env first.");
  }

  const local = new Client({ connectionString: LOCAL_URL });
  const target = new Client({ connectionString: targetUrl, ssl: { rejectUnauthorized: true }, connectionTimeoutMillis: 20_000 });
  await local.connect();
  await target.connect();

  // Tables in an order where each table comes after the tables it points to.
  const { rows: tableRows } = await local.query(
    "select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE'",
  );
  const { rows: fks } = await local.query(`
    select tc.table_name as child, ccu.table_name as parent
    from information_schema.table_constraints tc
    join information_schema.constraint_column_usage ccu on ccu.constraint_name = tc.constraint_name
    where tc.constraint_type = 'FOREIGN KEY' and tc.table_schema = 'public'`);
  const ordered: string[] = [];
  const pending = new Set<string>(tableRows.map((r) => r.table_name));
  while (pending.size) {
    const ready = [...pending].filter((t) =>
      fks.every((fk) => fk.child !== t || fk.parent === t || !pending.has(fk.parent)),
    );
    if (!ready.length) throw new Error(`Circular links between tables: ${[...pending].join(", ")}`);
    for (const t of ready) { ordered.push(t); pending.delete(t); }
  }

  const { rows: [{ n: existing }] } = await target.query(
    "select count(*)::int as n from suppliers",
  ).catch(() => { throw new Error("The Neon database has no tables yet. Run npm run db:migrate first."); });
  if (existing > 0 && !process.argv.includes("--replace")) {
    throw new Error(
      `Neon already has ${existing} supplier(s). To overwrite Neon's data with your local data, run: npm run db:copy-local -- --replace`,
    );
  }

  await target.query("begin");
  try {
    // Empty the target tables (children first), then copy (parents first).
    for (const t of [...ordered].reverse()) await target.query(`delete from "${t}"`);
    for (const t of ordered) {
      const { rows: cols } = await local.query(
        "select column_name, data_type from information_schema.columns where table_schema = 'public' and table_name = $1 order by ordinal_position",
        [t],
      );
      const { rows } = await local.query(`select * from "${t}"`);
      const names = cols.map((c) => `"${c.column_name}"`).join(", ");
      for (const row of rows) {
        const values = cols.map((c) =>
          (c.data_type === "jsonb" || c.data_type === "json") && row[c.column_name] !== null
            ? JSON.stringify(row[c.column_name])
            : row[c.column_name],
        );
        const params = cols.map((_, i) => `$${i + 1}`).join(", ");
        await target.query(`insert into "${t}" (${names}) values (${params})`, values);
      }
      console.log(`${t}: ${rows.length} row(s)`);
    }
    await target.query("commit");
    console.log("\nDone. Your local data is now in Neon.");
  } catch (err) {
    await target.query("rollback");
    throw err;
  } finally {
    await local.end();
    await target.end();
  }
}

main().catch((err) => {
  console.error(`\nCopy failed, nothing was changed in Neon: ${err.message}`);
  if (err.code === "ECONNREFUSED") console.error("The local database is not running. Start Docker Desktop and run npm run db:up.");
  process.exit(1);
});
