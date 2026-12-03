import { config } from "dotenv";
import { defineConfig } from "drizzle-kit";

// .env lives at the repo root
config({ path: "../../.env" });

export default defineConfig({
  schema: "./schema/index.ts",
  out: "./migrations",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL!,
  },
});
