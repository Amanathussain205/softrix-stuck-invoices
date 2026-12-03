import { config } from "dotenv";

// .env lives at the repo root; npm runs this app from apps/api.
config({ path: "../../.env" });

export const PORT = Number(process.env.API_PORT ?? 4000);

// Where the dashboard runs; used to send the user back after connecting QuickBooks.
export const WEB_URL = process.env.WEB_URL ?? "http://localhost:3000";

// Until supplier login exists, everything uses the demo supplier from the seed.
export const DEMO_SUPPLIER_EMAIL = process.env.DEMO_SUPPLIER_EMAIL ?? "demo@supplier.test";
