import { config } from "dotenv";
config({ path: "../../.env" });

import { Client } from "pg";

// npm run db:check — shows which database .env points at, and whether it is ready.
async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set in .env");
  const host = new URL(url.replace(/^postgres(ql)?:/, "http:")).hostname;
  console.log(`Database host: ${host}`);

  const online = !/^(localhost|127\.0\.0\.1)$/.test(host);
  const client = new Client({
    connectionString: url,
    ssl: online ? { rejectUnauthorized: true } : undefined,
    connectionTimeoutMillis: 20_000,
  });
  const started = Date.now();
  await client.connect();
  console.log(`Connected in ${Date.now() - started} ms`);

  const { rows: [v] } = await client.query("select current_database() as db, version() as version");
  console.log(`Database: ${v.db} (${String(v.version).split(" on ")[0]})`);

  const { rows: tables } = await client.query(
    "select table_name from information_schema.tables where table_schema = 'public' order by 1",
  );
  console.log(`Tables: ${tables.length ? tables.map((t) => t.table_name).join(", ") : "none yet — run npm run db:migrate"}`);

  const migrations = await client
    .query("select count(*)::int as n from drizzle.__drizzle_migrations")
    .then((r) => r.rows[0].n as number)
    .catch(() => 0);
  console.log(`Migrations applied: ${migrations} (the project has 5: 0000–0004)`);

  if (tables.some((t) => t.table_name === "suppliers")) {
    const { rows: [s] } = await client.query("select count(*)::int as n from suppliers");
    console.log(`Suppliers: ${s.n}${s.n === 0 ? " — create one with npm run create-supplier, or copy local data with npm run db:copy-local" : ""}`);
  }
  await client.end();
}

main().catch((err) => {
  console.error(`\nCould not use the database: ${err.code ?? ""} ${err.message}`);
  if (err.code === "ENOTFOUND") console.error("Check the host in DATABASE_URL (copy it again from Neon > Connect).");
  if (err.code === "28P01") console.error("Wrong password. In Neon, reset it or copy the connection string again.");
  if (err.code === "ETIMEDOUT" || /timeout/i.test(err.message))
    console.error("Timed out. Your network may block port 5432; try another network or a phone hotspot.");
  process.exit(1);
});
