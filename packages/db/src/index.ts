import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "../schema";

export * from "../schema";

// True when the URL points at this computer (the local Docker database).
function isLocal(databaseUrl: string) {
  return /@(localhost|127\.0\.0\.1|postgres)(:|\/)/.test(databaseUrl);
}

// Opens a connection pool to Postgres and returns a typed Drizzle client.
// Works with the local Docker database and with an online one such as Neon.
export function createDb(databaseUrl = process.env.DATABASE_URL) {
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is not set. Copy .env.example to .env at the repo root.");
  }
  const online = !isLocal(databaseUrl);
  const pool = new Pool({
    connectionString: databaseUrl,
    // Online databases always need SSL, even if the URL forgets sslmode.
    ssl: online && !/sslmode=disable/.test(databaseUrl) ? { rejectUnauthorized: true } : undefined,
    max: online ? 5 : 10,
    // Neon may take a few seconds to wake up after sleeping.
    connectionTimeoutMillis: online ? 20_000 : 5_000,
    // Close idle connections before Neon closes them on its side.
    idleTimeoutMillis: online ? 60_000 : 30_000,
    keepAlive: true,
  });
  // Neon closes idle connections when it goes to sleep. Without this handler
  // that closed connection would crash the whole API; the pool simply opens a new one.
  pool.on("error", (err) => {
    console.warn(`[db] idle connection closed: ${err.message}`);
  });
  return drizzle(pool, { schema });
}

export type Db = ReturnType<typeof createDb>;
